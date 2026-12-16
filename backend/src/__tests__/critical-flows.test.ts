import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;
const backendDir = path.resolve(__dirname, '../..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cogniva-e2e-'));
const tmpDbPath = path.join(tmpDir, 'test-database.db');

let server: ChildProcess;

function mergeCookies(existing: string, res: Response): string {
  const map = new Map<string, string>();
  for (const part of (existing || '').split(';').map((s) => s.trim()).filter(Boolean)) {
    const idx = part.indexOf('=');
    if (idx > 0) map.set(part.slice(0, idx), part.slice(idx + 1));
  }
  const setCookies = (res.headers as any).getSetCookie ? (res.headers as any).getSetCookie() : [];
  for (const sc of setCookies) {
    const pair = sc.split(';')[0].trim();
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx);
      const v = pair.slice(idx + 1);
      if (!v) map.delete(k);
      else map.set(k, v);
    }
  }
  return Array.from(map.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

async function waitForHealth(): Promise<void> {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Servidor de teste não respondeu em /api/health');
}

describe('Fluxos Críticos E2E — Cogniva MVP', () => {
  let adminCookie = '';
  let userCookie = '';
  let anonCookie = '';
  let resultId = '';

  before(async () => {
    const tsxBin = path.join(backendDir, 'node_modules/.bin/tsx');
    server = spawn(tsxBin, ['src/index.ts'], {
      cwd: backendDir,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        PORT: String(PORT),
        DATABASE_PATH: tmpDbPath,
        ASAAS_API_KEY: '', // force local demo checkout for automated tests
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForHealth();
  });

  after(() => {
    if (server) server.kill('SIGTERM');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. Sessão anônima (40 questões, 25 min, sem gabarito), salvamento, recuperação e finalização idempotente', async () => {
    const startRes = await fetch(`${BASE}/api/test/sessions`, { method: 'POST' });
    assert.equal(startRes.status, 201);
    anonCookie = mergeCookies('', startRes);
    const s = (await startRes.json()) as any;
    assert.equal(s.totalQuestions, 40);
    assert.equal(s.durationMinutes, 25);
    assert(!JSON.stringify(s).includes('correctOptionId'));

    // Auto-save answer
    const q0 = s.questions[0];
    const saveRes = await fetch(`${BASE}/api/test/sessions/${s.sessionId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: anonCookie },
      body: JSON.stringify({ questionId: q0.id, selectedOptionId: q0.options[0].id, responseTimeSeconds: 9 }),
    });
    assert.equal(saveRes.status, 200);

    // Recover active session after reload
    const recRes = await fetch(`${BASE}/api/test/sessions/active`, {
      headers: { Cookie: anonCookie },
    });
    const rec = (await recRes.json()) as any;
    assert.equal(rec.active, true);
    assert.equal(rec.savedAnswers[q0.id].selectedOptionId, q0.options[0].id);

    // Idempotent completion
    const c1 = (await (
      await fetch(`${BASE}/api/test/sessions/${s.sessionId}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: anonCookie },
        body: JSON.stringify({}),
      })
    ).json()) as any;
    const c2 = (await (
      await fetch(`${BASE}/api/test/sessions/${s.sessionId}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: anonCookie },
        body: JSON.stringify({}),
      })
    ).json()) as any;
    assert.equal(c1.resultId, c2.resultId);
    resultId = c1.resultId;
  });

  it('2. Pós-teste anônimo exige cadastro/login, vincula sessão com cookie HttpOnly e exibe resultado básico', async () => {
    const gate = (await (
      await fetch(`${BASE}/api/test/results/${resultId}`, { headers: { Cookie: anonCookie } })
    ).json()) as any;
    assert.equal(gate.requiresAuth, true);

    const regRes = await fetch(`${BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: anonCookie },
      body: JSON.stringify({
        name: 'Usuário E2E',
        email: 'e2e@cogniva.test',
        password: 'Password@123',
        age: 26,
      }),
    });
    assert.equal(regRes.status, 201);
    const setCookies = ((regRes.headers as any).getSetCookie?.() || []) as string[];
    assert(setCookies.some((c) => c.startsWith('cogniva_session=') && c.includes('HttpOnly')));
    userCookie = mergeCookies(anonCookie, regRes);

    const basic = (await (
      await fetch(`${BASE}/api/test/results/${resultId}`, { headers: { Cookie: userCookie } })
    ).json()) as any;
    assert.equal(basic.requiresAuth, false);
    assert.equal(basic.cognitiveScore, null);
    assert.equal(typeof basic.accuracy, 'number');
  });

  it('3. Checkout, confirmação de pagamento, liberação do relatório e PDF de 6 páginas com cache', async () => {
    // PDF blocked before payment
    const blockedPdf = await fetch(`${BASE}/api/reports/${resultId}/pdf`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(blockedPdf.status, 402);

    const pay = (await (
      await fetch(`${BASE}/api/checkout/${resultId}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: userCookie },
        body: JSON.stringify({
          billingType: 'PIX',
          customerName: 'Usuário E2E',
          customerEmail: 'e2e@cogniva.test',
          customerCpf: '12345678909',
        }),
      })
    ).json()) as any;

    const confirmRes = await fetch(
      `${BASE}/api/checkout/payment/${pay.payment.id}/simulate-confirm`,
      { method: 'POST', headers: { Cookie: userCookie } }
    );
    assert.equal(confirmRes.status, 200);

    const fullRep = await fetch(`${BASE}/api/reports/${resultId}`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(fullRep.status, 200);

    const pdf1 = await fetch(`${BASE}/api/reports/${resultId}/pdf`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(pdf1.status, 200);
    assert.equal(pdf1.headers.get('x-report-cache'), 'MISS');
    const buf = Buffer.from(await pdf1.arrayBuffer());
    assert.equal(buf.subarray(0, 5).toString('utf8'), '%PDF-');
    const pages = (buf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
    assert.equal(pages, 6);

    const pdf2 = await fetch(`${BASE}/api/reports/${resultId}/pdf`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(pdf2.headers.get('x-report-cache'), 'HIT');
  });

  it('4. Controle de acesso administrativo, KPIs reais e validação de perguntas ativas nas configurações', async () => {
    // Regular user must get 403 on admin routes
    const denied = await fetch(`${BASE}/api/admin/overview`, { headers: { Cookie: userCookie } });
    assert.equal(denied.status, 403);

    const adminLogin = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cogniva.com.br', password: 'Admin@123' }),
    });
    assert.equal(adminLogin.status, 200);
    adminCookie = mergeCookies('', adminLogin);

    const ov = (await (
      await fetch(`${BASE}/api/admin/overview`, { headers: { Cookie: adminCookie } })
    ).json()) as any;
    assert(ov.kpis.totalUsers >= 2);
    assert(ov.kpis.testsStarted >= 1);
    assert(ov.kpis.testsCompleted >= 1);
    assert(ov.kpis.paidOrders >= 1);
    assert(ov.kpis.totalRevenue > 0);
    assert(ov.kpis.monthlyRevenue > 0);
    assert.equal(ov.kpis.activeQuestions, 40);

    // Settings validation must reject requesting more active questions than exist
    const invalidSettings = await fetch(`${BASE}/api/admin/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        questions_per_test: '50',
        category_distribution: {
          visual_matrix: 20,
          visual_sequence: 10,
          spatial_reasoning: 8,
          numerical_reasoning: 6,
          logical_reasoning: 6,
        },
      }),
    });
    assert.equal(invalidSettings.status, 400);

    // Users table includes total_paid
    const usersData = (await (
      await fetch(`${BASE}/api/admin/users`, { headers: { Cookie: adminCookie } })
    ).json()) as any;
    const e2eUser = usersData.users.find((u: any) => u.email === 'e2e@cogniva.test');
    assert(e2eUser.total_paid > 0);
    const adminUser = usersData.users.find((u: any) => u.email === 'admin@cogniva.com.br');

    // Admin cannot reset another admin's password via regular-user reset endpoint
    const denyAdminPass = await fetch(`${BASE}/api/admin/users/${adminUser.id}/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ newPassword: 'BlockedPassword@1' }),
    });
    assert.equal(denyAdminPass.status, 403);

    // Admin CAN reset regular user's password, and user can log in with the new password
    const okUserPass = await fetch(`${BASE}/api/admin/users/${e2eUser.id}/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ newPassword: 'NovaSenha@456' }),
    });
    assert.equal(okUserPass.status, 200);

    const loginNewPass = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'e2e@cogniva.test', password: 'NovaSenha@456' }),
    });
    assert.equal(loginNewPass.status, 200);
    // Restore original password so LGPD deletion test below uses 'Password@123'
    await fetch(`${BASE}/api/admin/users/${e2eUser.id}/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ newPassword: 'Password@123' }),
    });

    // Explicit administrative recalculation preserves previous version & invalidates PDF cache
    const recalcRes = await fetch(`${BASE}/api/admin/results/${resultId}/recalculate`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    assert.equal(recalcRes.status, 200);
    const recalcJson = (await recalcRes.json()) as any;
    assert.equal(recalcJson.scoringVersion, '4.0.0');
    assert.equal(recalcJson.previousVersionsCount, 1);
    assert.equal(recalcJson.report.previousVersions.length, 1);

    // Admin Email Automation CRUD, active/inactive toggle, preview & SMTP config
    const tplList = (await (
      await fetch(`${BASE}/api/admin/emails/templates`, { headers: { Cookie: adminCookie } })
    ).json()) as any;
    assert(tplList.templates.length >= 3);

    const createTpl = await fetch(`${BASE}/api/admin/emails/templates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        name: 'Follow-up 3 dias',
        subject: '{{primeiro_nome}}, finalize seu relatório',
        body_html: '<p>Oi {{nome}}</p><a href="{{link_pagamento}}">Pagar agora</a>',
        trigger_event: 'test_completed',
        delay_value: 3,
        delay_unit: 'days',
        payment_condition: 'unpaid_only',
        active: true,
      }),
    });
    assert.equal(createTpl.status, 201);
    const createdTpl = ((await createTpl.json()) as any).template;

    const toggleOff = await fetch(`${BASE}/api/admin/emails/templates/${createdTpl.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ active: false }),
    });
    assert.equal(toggleOff.status, 200);
    assert.equal(((await toggleOff.json()) as any).active, false);

    const previewRes = await fetch(`${BASE}/api/admin/emails/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        subject: createdTpl.subject,
        body_html: createdTpl.body_html,
      }),
    });
    assert.equal(previewRes.status, 200);
    const previewData = (await previewRes.json()) as any;
    assert(previewData.html.includes('/checkout/exemplo-resultado'));

    const smtpSave = await fetch(`${BASE}/api/admin/emails/smtp`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        enabled: false,
        host: 'smtp.hostinger.com',
        port: 587,
        secure: false,
        user: 'contato@cogniva.com.br',
        pass: 'senha-teste',
        fromName: 'Cogniva',
        fromEmail: 'contato@cogniva.com.br',
      }),
    });
    assert.equal(smtpSave.status, 200);
    const smtpJson = (await smtpSave.json()) as any;
    assert.equal(smtpJson.smtp.hasPassword, true);
    assert.equal(smtpJson.smtp.pass, undefined);

    // Asaas webhook rejects invalid token (401) and accepts valid token (200)
    const badWebhook = await fetch(`${BASE}/api/webhooks/asaas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'asaas-access-token': 'wrong-token' },
      body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: 'pay_x' } }),
    });
    assert.equal(badWebhook.status, 401);

    const okWebhook = await fetch(`${BASE}/api/webhooks/asaas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'asaas-access-token': 'cogniva-webhook-secret-local',
      },
      body: JSON.stringify({
        event: 'PAYMENT_CONFIRMED',
        payment: { id: 'pay_webhook_test', externalReference: resultId, status: 'CONFIRMED' },
      }),
    });
    assert.equal(okWebhook.status, 200);
    const okWebhookJson = (await okWebhook.json()) as any;
    assert.equal(okWebhookJson.received, true);
    assert.equal(okWebhookJson.resultId, resultId);
  });

  it('5. Exclusão de conta LGPD remove usuário e PDF mantendo pagamento anonimizado', async () => {
    const del = await fetch(`${BASE}/api/auth/delete-account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: userCookie },
      body: JSON.stringify({ password: 'Password@123', reason: 'Teste automatizado' }),
    });
    assert.equal(del.status, 200);
    const delJson = (await del.json()) as any;
    assert.equal(delJson.deleted, true);
    assert.equal(delJson.retainedPaymentsCount, 1);

    // Payment still visible in admin (anonymized), and admin can permanently delete payment & user records
    const payList = (await (
      await fetch(`${BASE}/api/admin/payments`, { headers: { Cookie: adminCookie } })
    ).json()) as any;
    const anonPayment = payList.payments.find(
      (p: any) => p.customer_email === 'anonimizado@lgpd.local'
    );
    assert(anonPayment);

    const delPay = await fetch(`${BASE}/api/admin/payments/${anonPayment.id}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert.equal(delPay.status, 200);

    // Admin can delete another user (demo user), and cannot delete self
    const uList = (await (
      await fetch(`${BASE}/api/admin/users`, { headers: { Cookie: adminCookie } })
    ).json()) as any;
    const demoUser = uList.users.find((u: any) => u.email === 'demo@cogniva.com.br');
    const adminUser = uList.users.find((u: any) => u.email === 'admin@cogniva.com.br');

    const delSelf = await fetch(`${BASE}/api/admin/users/${adminUser.id}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert.equal(delSelf.status, 400);

    const delDemo = await fetch(`${BASE}/api/admin/users/${demoUser.id}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert.equal(delDemo.status, 200);
  });
});
