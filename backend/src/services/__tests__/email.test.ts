import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { SentMailRecord } from '../emailService';

describe('Automação de E-mails, Regras e SMTP — Cogniva', () => {
  const sentMails: SentMailRecord[] = [];
  let tmpDir = '';
  let dbMod: typeof import('../../db/database');
  let emailMod: typeof import('../emailService');

  let unpaidUserId = '';
  let unpaidResultId = '';
  let paidUserId = '';
  let paidResultId = '';

  before(async () => {
    // Set isolated DATABASE_PATH BEFORE dynamically importing database/migrations/emailService
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cogniva-email-test-'));
    process.env.DATABASE_PATH = path.join(tmpDir, 'email-test.db');

    dbMod = await import('../../db/database');
    const migratorMod = await import('../../db/migrations/migrator');
    emailMod = await import('../emailService');

    migratorMod.runMigrations();
    emailMod.setCustomEmailTransportForTests(async (mail) => {
      sentMails.push(mail);
    });

    const { db } = dbMod;

    unpaidUserId = crypto.randomUUID();
    paidUserId = crypto.randomUUID();

    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, active)
       VALUES (?, ?, ?, 'hash', 'user', 1)`
    ).run(unpaidUserId, 'Ana Costa', 'ana@teste.com');

    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, active)
       VALUES (?, ?, ?, 'hash', 'user', 1)`
    ).run(paidUserId, 'Carlos Lima', 'carlos@teste.com');

    const s1 = crypto.randomUUID();
    const s2 = crypto.randomUUID();
    unpaidResultId = crypto.randomUUID();
    paidResultId = crypto.randomUUID();

    const nowIso = new Date().toISOString();
    const sampleReportJson = JSON.stringify({
      accuracy: 65,
      accuracyFormatted: '65%',
      performanceClassification: { label: 'Desempenho intermediário' },
    });

    db.prepare(
      `INSERT INTO test_sessions (id, user_id, status, started_at, expires_at, completed_at, total_time_seconds)
       VALUES (?, ?, 'completed', ?, ?, datetime('now'), 420)`
    ).run(s1, unpaidUserId, nowIso, nowIso);

    db.prepare(
      `INSERT INTO results (
        id, session_id, total_questions, correct_answers, incorrect_answers, unanswered_questions,
        accuracy, cognitive_score, total_time_seconds, category_scores_json, difficulty_scores_json,
        report_json, scoring_version, is_unlocked, created_at
      ) VALUES (?, ?, 40, 26, 14, 0, 65, 68, 420, '[]', '[]', ?, '4.0.0', 0, datetime('now'))`
    ).run(unpaidResultId, s1, sampleReportJson);

    db.prepare(
      `INSERT INTO test_sessions (id, user_id, status, started_at, expires_at, completed_at, total_time_seconds)
       VALUES (?, ?, 'completed', ?, ?, datetime('now'), 480)`
    ).run(s2, paidUserId, nowIso, nowIso);

    db.prepare(
      `INSERT INTO results (
        id, session_id, total_questions, correct_answers, incorrect_answers, unanswered_questions,
        accuracy, cognitive_score, total_time_seconds, category_scores_json, difficulty_scores_json,
        report_json, scoring_version, is_unlocked, created_at
      ) VALUES (?, ?, 40, 32, 8, 0, 80, 82, 480, '[]', '[]', ?, '4.0.0', 1, datetime('now'))`
    ).run(paidResultId, s2, sampleReportJson);

    db.prepare(
      `INSERT INTO payments (id, user_id, result_id, amount_cents, currency, status, paid_at)
       VALUES (?, ?, ?, 2990, 'BRL', 'paid', datetime('now'))`
    ).run(crypto.randomUUID(), paidUserId, paidResultId);
  });

  after(() => {
    emailMod?.setCustomEmailTransportForTests(null);
    dbMod?.db.close();
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. Sanitiza HTML malicioso preservando formatação e botão de pagamento com variáveis substituídas', () => {
    const dirty =
      '<p>Olá <strong>{{nome}}</strong></p><script>alert(1)</script><a href="{{link_pagamento}}" onclick="evil()">Pagar</a>';
    const clean = emailMod.sanitizeEmailHtml(dirty);
    assert.ok(!clean.includes('<script>'));
    assert.ok(!clean.includes('onclick='));

    const rendered = emailMod.renderEmailContent(
      { subject: 'Oi {{primeiro_nome}} ({{percentual}})', body_html: dirty },
      emailMod.buildSampleEmailVariables()
    );
    assert.equal(rendered.subject, 'Oi Mariana (70%)');
    assert.ok(rendered.html.includes('Mariana Silva'));
    assert.ok(rendered.html.includes('/checkout/exemplo-resultado'));
  });

  it('2. Salva configuração SMTP mascarando a senha e preservando-a quando não enviada novamente', () => {
    const saved = emailMod.saveSmtpConfig({
      enabled: true,
      host: 'smtp.exemplo.com',
      port: 587,
      secure: false,
      user: 'envio@exemplo.com',
      pass: 'segredo-super-forte',
      fromName: 'Cogniva',
      fromEmail: 'contato@exemplo.com',
      replyTo: 'suporte@exemplo.com',
    });
    assert.equal(saved.enabled, true);
    assert.equal(saved.hasPassword, true);
    assert.equal((saved as any).pass, undefined);

    const updated = emailMod.saveSmtpConfig({
      enabled: true,
      host: 'smtp2.exemplo.com',
      port: 465,
      secure: true,
      user: 'envio@exemplo.com',
      fromName: 'Cogniva',
      fromEmail: 'contato@exemplo.com',
    });
    assert.equal(updated.host, 'smtp2.exemplo.com');
    assert.equal(updated.hasPassword, true);
    assert.equal(emailMod.getPublicSmtpConfig().port, 465);
  });

  it('3. Dispara e-mail imediato pós-teste com link de pagamento do usuário e garante idempotência', async () => {
    sentMails.length = 0;
    const res1 = await emailMod.triggerImmediateEmailsForResult(unpaidResultId, 'test_completed');
    assert.equal(res1.sent, 1);
    assert.equal(sentMails.length, 1);
    assert.equal(sentMails[0].to, 'ana@teste.com');
    assert.ok(sentMails[0].html.includes(`/checkout/${unpaidResultId}`));
    assert.ok(sentMails[0].html.includes('Ana Costa'));

    // Second trigger for same result MUST NOT duplicate
    const res2 = await emailMod.triggerImmediateEmailsForResult(unpaidResultId, 'test_completed');
    assert.equal(res2.sent, 0);
    assert.equal(sentMails.length, 1);
  });

  it('4. Regras "2 dias após o teste sem pagamento" e "1 dia após pagamento" respeitam prazo e condição', async () => {
    sentMails.length = 0;

    // 12 hours later: neither delayed rule is due yet
    const plus12h = new Date(Date.now() + 12 * 60 * 60 * 1000);
    const sweep12h = await emailMod.processDueScheduledEmails(plus12h);
    assert.equal(sweep12h.sent, 0);
    assert.equal(sentMails.length, 0);

    // 2 days + 5 minutes later:
    // - Ana (unpaid) receives tpl-unpaid-2days (2 dias após o teste sem pagamento)
    // - Carlos (paid) receives tpl-paid-1day (1 dia após pagamento) and MUST NOT receive tpl-unpaid-2days
    const plus2d = new Date(Date.now() + (2 * 24 * 60 + 5) * 60 * 1000);
    const sweep2d = await emailMod.processDueScheduledEmails(plus2d);
    assert.equal(sweep2d.sent, 2);

    const anaMail = sentMails.find((m) => m.to === 'ana@teste.com');
    const carlosMail = sentMails.find((m) => m.to === 'carlos@teste.com');
    assert.ok(anaMail, 'Ana deveria receber o lembrete de 2 dias sem pagamento');
    assert.ok(anaMail.html.includes(`/checkout/${unpaidResultId}`));
    assert.ok(carlosMail, 'Carlos deveria receber o acompanhamento de 1 dia pós-pagamento');
    assert.ok(carlosMail.html.includes(`/reports/${paidResultId}`));
    assert.equal(
      sentMails.filter((m) => m.to === 'carlos@teste.com').length,
      1,
      'Carlos (já pago) NÃO pode receber o lembrete de não pago'
    );
  });

  it('5. E-mail marcado como inativo não é disparado pelo agendador', async () => {
    sentMails.length = 0;
    const inactiveId = crypto.randomUUID();
    dbMod.db
      .prepare(
        `INSERT INTO email_templates (
          id, name, subject, body_html, trigger_event, delay_value, delay_unit, payment_condition, active
        ) VALUES (?, 'Teste Inativo', 'Inativo', '<p>Não enviar</p>', 'test_completed', 0, 'immediate', 'any', 0)`
      )
      .run(inactiveId);

    const sweep = await emailMod.processDueScheduledEmails(
      new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)
    );
    assert.equal(sweep.sent, 0);
    assert.equal(sentMails.length, 0);
  });
});
