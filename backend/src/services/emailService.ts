import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { config } from '../config';
import { db, getSetting, setSetting } from '../db/database';
import { formatPercentPtBr } from './formatters';
import { logError } from './logger';

export type EmailTriggerEvent = 'test_completed' | 'payment_confirmed';
export type EmailDelayUnit = 'immediate' | 'minutes' | 'hours' | 'days';
export type EmailPaymentCondition = 'any' | 'unpaid_only' | 'paid_only';

export interface EmailTemplateRow {
  id: string;
  name: string;
  subject: string;
  body_html: string;
  trigger_event: EmailTriggerEvent;
  delay_value: number;
  delay_unit: EmailDelayUnit;
  payment_condition: EmailPaymentCondition;
  active: number;
  created_at: string;
  updated_at: string;
}

export interface SmtpConfig {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
}

export interface PublicSmtpConfig {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  hasPassword: boolean;
  fromName: string;
  fromEmail: string;
  replyTo: string;
}

export interface EmailVariables {
  nome: string;
  primeiro_nome: string;
  acertos: string;
  total_perguntas: string;
  percentual: string;
  classificacao: string;
  preco_relatorio: string;
  plataforma: string;
  link_pagamento: string;
  link_resultado: string;
  link_relatorio: string;
}

export interface SentMailRecord {
  to: string;
  from: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}

type CustomTransportFn = (mail: SentMailRecord) => Promise<void>;

let customTransportForTests: CustomTransportFn | null = null;
let schedulerTimer: NodeJS.Timeout | null = null;
let isProcessingQueue = false;

export function setCustomEmailTransportForTests(fn: CustomTransportFn | null): void {
  customTransportForTests = fn;
}

export function getSmtpConfig(): SmtpConfig {
  return {
    enabled: getSetting('smtp_enabled', '0') === '1',
    host: getSetting('smtp_host', '').trim(),
    port: parseInt(getSetting('smtp_port', '587'), 10) || 587,
    secure: getSetting('smtp_secure', '0') === '1',
    user: getSetting('smtp_user', '').trim(),
    pass: getSetting('smtp_pass', ''),
    fromName: getSetting('smtp_from_name', getSetting('site_name', 'IQ Test')).trim() || 'IQ Test',
    fromEmail: getSetting('smtp_from_email', '').trim(),
    replyTo: getSetting('smtp_reply_to', '').trim(),
  };
}

export function getPublicSmtpConfig(): PublicSmtpConfig {
  const cfg = getSmtpConfig();
  return {
    enabled: cfg.enabled,
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    user: cfg.user,
    hasPassword: Boolean(cfg.pass),
    fromName: cfg.fromName,
    fromEmail: cfg.fromEmail,
    replyTo: cfg.replyTo,
  };
}

export function saveSmtpConfig(input: {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass?: string;
  clearPassword?: boolean;
  fromName: string;
  fromEmail: string;
  replyTo?: string;
}): PublicSmtpConfig {
  setSetting('smtp_enabled', input.enabled ? '1' : '0');
  setSetting('smtp_host', input.host.trim());
  setSetting('smtp_port', String(input.port));
  setSetting('smtp_secure', input.secure ? '1' : '0');
  setSetting('smtp_user', input.user.trim());
  if (input.clearPassword) {
    setSetting('smtp_pass', '');
  } else if (typeof input.pass === 'string' && input.pass.length > 0) {
    setSetting('smtp_pass', input.pass);
  }
  setSetting('smtp_from_name', input.fromName.trim() || 'IQ Test');
  setSetting('smtp_from_email', input.fromEmail.trim());
  setSetting('smtp_reply_to', (input.replyTo || '').trim());
  return getPublicSmtpConfig();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Strips executable markup and event handlers while preserving rich email formatting & inline styles.
 */
export function sanitizeEmailHtml(rawHtml: string): string {
  return (rawHtml || '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<(object|embed|form|meta|base|link)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1="#"');
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr)>/gi, '\n')
    .replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([^<]+)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function wrapEmailLayout(bodyHtml: string, siteName: string): string {
  const safeSite = escapeHtml(siteName || 'IQ Test');
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F1F5F9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E2E8F0;">
          <tr>
            <td style="background-color:#0B1120;padding:22px 28px;border-bottom:3px solid #7C3AED;">
              <span style="font-size:18px;font-weight:800;letter-spacing:1px;color:#FFFFFF;">${safeSite}</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;font-size:15px;line-height:1.65;color:#1E293B;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;padding:18px 28px;border-top:1px solid #E2E8F0;font-size:12px;line-height:1.5;color:#64748B;text-align:center;">
              ${safeSite} • Avaliação cognitiva de caráter exclusivamente informativo e recreativo.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderEmailContent(
  template: { subject: string; body_html: string },
  vars: EmailVariables
): { subject: string; html: string; text: string } {
  const urlKeys = new Set<keyof EmailVariables>([
    'link_pagamento',
    'link_resultado',
    'link_relatorio',
  ]);

  let renderedSubject = template.subject;
  let renderedBody = sanitizeEmailHtml(template.body_html);

  for (const [key, value] of Object.entries(vars) as Array<[keyof EmailVariables, string]>) {
    const tokenRegex = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'gi');
    renderedSubject = renderedSubject.replace(tokenRegex, value);
    renderedBody = renderedBody.replace(
      tokenRegex,
      urlKeys.has(key) ? value : escapeHtml(value)
    );
  }

  const fullHtml = wrapEmailLayout(renderedBody, vars.plataforma);
  const plainText = htmlToPlainText(renderedBody);

  return {
    subject: renderedSubject,
    html: fullHtml,
    text: plainText,
  };
}

export function buildSampleEmailVariables(): EmailVariables {
  const appUrl = config.appUrl.replace(/\/+$/, '');
  const siteName = getSetting('site_name', 'IQ Test');
  const priceNum = parseFloat(getSetting('report_price', '29.90')) || 29.9;
  const priceStr = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(priceNum);

  return {
    nome: 'Mariana Silva',
    primeiro_nome: 'Mariana',
    acertos: '28',
    total_perguntas: '40',
    percentual: '70%',
    classificacao: 'Desempenho intermediário',
    preco_relatorio: priceStr,
    plataforma: siteName,
    link_pagamento: `${appUrl}/checkout/exemplo-resultado`,
    link_resultado: `${appUrl}/result/exemplo-resultado`,
    link_relatorio: `${appUrl}/reports/exemplo-resultado`,
  };
}

export function computeDelayMs(delayValue: number, delayUnit: EmailDelayUnit): number {
  const safeVal = Math.max(0, Math.floor(Number(delayValue) || 0));
  switch (delayUnit) {
    case 'immediate':
      return 0;
    case 'minutes':
      return safeVal * 60 * 1000;
    case 'hours':
      return safeVal * 60 * 60 * 1000;
    case 'days':
      return safeVal * 24 * 60 * 60 * 1000;
  }
}

export function describeRulePtBr(tpl: {
  trigger_event: EmailTriggerEvent;
  delay_value: number;
  delay_unit: EmailDelayUnit;
  payment_condition: EmailPaymentCondition;
}): string {
  const triggerLabel =
    tpl.trigger_event === 'payment_confirmed'
      ? 'após confirmar o pagamento'
      : 'após concluir o teste';

  let delayLabel = 'Imediatamente';
  if (tpl.delay_unit !== 'immediate' && tpl.delay_value > 0) {
    const unitMap: Record<Exclude<EmailDelayUnit, 'immediate'>, [string, string]> = {
      minutes: ['minuto', 'minutos'],
      hours: ['hora', 'horas'],
      days: ['dia', 'dias'],
    };
    const [sing, plur] = unitMap[tpl.delay_unit];
    delayLabel = `${tpl.delay_value} ${tpl.delay_value === 1 ? sing : plur}`;
  }

  let condLabel = '';
  if (tpl.payment_condition === 'unpaid_only') {
    condLabel = ' • somente se não pagou';
  } else if (tpl.payment_condition === 'paid_only') {
    condLabel = ' • somente se já pagou';
  }

  return `${delayLabel} ${triggerLabel}${condLabel}`;
}

function parseSqliteDateMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const ms = new Date(normalized).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function createNodemailerTransport(cfg: SmtpConfig) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

export async function sendRawEmail(
  mail: { to: string; subject: string; html: string; text: string },
  smtpOverride?: SmtpConfig
): Promise<void> {
  const cfg = smtpOverride || getSmtpConfig();
  const fromAddr = cfg.fromEmail || cfg.user || 'no-reply@cogniva.local';
  const fromHeader = cfg.fromName ? `"${cfg.fromName.replace(/"/g, '')}" <${fromAddr}>` : fromAddr;

  const payload: SentMailRecord = {
    to: mail.to,
    from: fromHeader,
    replyTo: cfg.replyTo || undefined,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  };

  if (customTransportForTests) {
    await customTransportForTests(payload);
    return;
  }

  if (!cfg.host || !cfg.fromEmail) {
    throw new Error('Configuração SMTP incompleta (informe host e e-mail remetente).');
  }

  const transporter = createNodemailerTransport(cfg);
  await transporter.sendMail(payload);
}

export async function verifyAndTestSmtp(targetEmail?: string): Promise<{
  verified: boolean;
  testEmailSent: boolean;
  message: string;
}> {
  const cfg = getSmtpConfig();
  if (!customTransportForTests) {
    if (!cfg.host) {
      throw new Error('Informe o servidor SMTP (Host) antes de testar.');
    }
    const transporter = createNodemailerTransport(cfg);
    await transporter.verify();
  }

  if (targetEmail && targetEmail.trim()) {
    const siteName = getSetting('site_name', 'IQ Test');
    const rendered = renderEmailContent(
      {
        subject: `Teste de conexão SMTP — ${siteName}`,
        body_html: `<p>Olá!</p><p>Este é um e-mail de teste enviado pelo painel administrativo da <strong>${escapeHtml(
          siteName
        )}</strong> para confirmar que o seu servidor SMTP está funcionando corretamente.</p>`,
      },
      buildSampleEmailVariables()
    );
    await sendRawEmail(
      {
        to: targetEmail.trim(),
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      },
      cfg
    );
    return {
      verified: true,
      testEmailSent: true,
      message: `Conexão SMTP validada e e-mail de teste enviado para ${targetEmail.trim()}.`,
    };
  }

  return {
    verified: true,
    testEmailSent: false,
    message: 'Conexão com o servidor SMTP validada com sucesso.',
  };
}

interface CandidateResultRow {
  result_id: string;
  session_id: string;
  total_questions: number;
  correct_answers: number;
  accuracy: number;
  report_json: string;
  is_unlocked: number;
  result_created_at: string;
  user_id: string;
  user_name: string;
  user_email: string;
  paid_at: string | null;
}

function buildVariablesFromCandidate(row: CandidateResultRow): EmailVariables {
  const appUrl = config.appUrl.replace(/\/+$/, '');
  const siteName = getSetting('site_name', 'IQ Test');
  const priceNum = parseFloat(getSetting('report_price', '29.90')) || 29.9;
  const priceStr = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(priceNum);

  let classificationLabel = 'Desempenho';
  let accuracyFormatted = formatPercentPtBr(row.accuracy);
  try {
    const rep = JSON.parse(row.report_json);
    classificationLabel =
      rep.performanceClassification?.label ||
      rep.classification?.label ||
      rep.levelLabel ||
      'Desempenho';
    if (rep.accuracyFormatted) {
      accuracyFormatted = rep.accuracyFormatted;
    }
  } catch {
    // fallback to row defaults
  }

  const fullName = (row.user_name || 'Participante').trim();
  const firstName = fullName.split(/\s+/)[0] || fullName;

  return {
    nome: fullName,
    primeiro_nome: firstName,
    acertos: String(row.correct_answers),
    total_perguntas: String(row.total_questions),
    percentual: accuracyFormatted,
    classificacao: classificationLabel,
    preco_relatorio: priceStr,
    plataforma: siteName,
    link_pagamento: `${appUrl}/checkout/${row.result_id}`,
    link_resultado: `${appUrl}/result/${row.result_id}`,
    link_relatorio: `${appUrl}/reports/${row.result_id}`,
  };
}

function matchesPaymentCondition(
  condition: EmailPaymentCondition,
  isPaid: boolean
): boolean {
  if (condition === 'unpaid_only') return !isPaid;
  if (condition === 'paid_only') return isPaid;
  return true;
}

function isCandidateDueForTemplate(
  tpl: EmailTemplateRow,
  row: CandidateResultRow,
  nowMs: number
): boolean {
  if (!tpl.active) return false;
  if (!row.user_email || !row.user_email.includes('@')) return false;

  const isPaid = Boolean(row.is_unlocked) || Boolean(row.paid_at);
  if (!matchesPaymentCondition(tpl.payment_condition, isPaid)) {
    return false;
  }

  const delayMs = computeDelayMs(tpl.delay_value, tpl.delay_unit);

  if (tpl.trigger_event === 'test_completed') {
    const refMs = parseSqliteDateMs(row.result_created_at);
    if (refMs === null) return false;
    return refMs + delayMs <= nowMs;
  }

  if (tpl.trigger_event === 'payment_confirmed') {
    if (!isPaid || !row.paid_at) return false;
    const refMs = parseSqliteDateMs(row.paid_at);
    if (refMs === null) return false;
    return refMs + delayMs <= nowMs;
  }

  return false;
}

async function deliverTemplateToCandidate(
  tpl: EmailTemplateRow,
  row: CandidateResultRow
): Promise<'sent' | 'failed' | 'duplicate'> {
  // Check idempotency before sending
  const existing = db
    .prepare('SELECT id, status FROM email_logs WHERE template_id = ? AND result_id = ?')
    .get(tpl.id, row.result_id) as { id: string; status: string } | undefined;

  if (existing && existing.status === 'sent') {
    return 'duplicate';
  }

  const vars = buildVariablesFromCandidate(row);
  const rendered = renderEmailContent(tpl, vars);

  try {
    await sendRawEmail({
      to: row.user_email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    db.prepare(
      `INSERT INTO email_logs (id, template_id, result_id, user_id, recipient_email, subject, status, error_message, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, 'sent', '', datetime('now'))
       ON CONFLICT(template_id, result_id) DO UPDATE SET
         status = 'sent',
         subject = excluded.subject,
         error_message = '',
         sent_at = datetime('now')`
    ).run(
      crypto.randomUUID(),
      tpl.id,
      row.result_id,
      row.user_id,
      row.user_email,
      rendered.subject
    );

    return 'sent';
  } catch (err: any) {
    const errMsg = String(err?.message || err || 'Erro desconhecido no envio SMTP').slice(0, 500);
    logError('emailService.deliverTemplateToCandidate', err, {
      templateId: tpl.id,
      resultId: row.result_id,
      recipient: row.user_email,
    });

    db.prepare(
      `INSERT INTO email_logs (id, template_id, result_id, user_id, recipient_email, subject, status, error_message, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, 'failed', ?, datetime('now'))
       ON CONFLICT(template_id, result_id) DO UPDATE SET
         status = 'failed',
         subject = excluded.subject,
         error_message = excluded.error_message,
         sent_at = datetime('now')`
    ).run(
      crypto.randomUUID(),
      tpl.id,
      row.result_id,
      row.user_id,
      row.user_email,
      rendered.subject,
      errMsg
    );

    return 'failed';
  }
}

function loadCandidateForResult(resultId: string): CandidateResultRow | undefined {
  return db
    .prepare(
      `SELECT r.id as result_id,
              r.session_id,
              r.total_questions,
              r.correct_answers,
              r.accuracy,
              r.report_json,
              r.is_unlocked,
              r.created_at as result_created_at,
              u.id as user_id,
              u.name as user_name,
              u.email as user_email,
              (SELECT p.paid_at FROM payments p WHERE p.result_id = r.id AND p.status = 'paid' ORDER BY p.paid_at DESC LIMIT 1) as paid_at
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       JOIN users u ON u.id = ts.user_id
       WHERE r.id = ? AND u.active = 1`
    )
    .get(resultId) as CandidateResultRow | undefined;
}

/**
 * Fires immediate emails (delay_unit = 'immediate' or delay_value = 0) right after an event occurs
 * (test completion for authenticated users, session claim after anonymous signup/login, or payment confirmation).
 */
export async function triggerImmediateEmailsForResult(
  resultId: string,
  event: EmailTriggerEvent
): Promise<{ sent: number; failed: number }> {
  const cfg = getSmtpConfig();
  if (!cfg.enabled && !customTransportForTests) {
    return { sent: 0, failed: 0 };
  }

  const candidate = loadCandidateForResult(resultId);
  if (!candidate) return { sent: 0, failed: 0 };

  const templates = db
    .prepare(
      `SELECT * FROM email_templates
       WHERE active = 1
         AND trigger_event = ?
         AND (delay_unit = 'immediate' OR delay_value = 0)
       ORDER BY created_at ASC`
    )
    .all(event) as EmailTemplateRow[];

  let sent = 0;
  let failed = 0;
  const nowMs = Date.now();

  for (const tpl of templates) {
    if (!isCandidateDueForTemplate(tpl, candidate, nowMs)) continue;
    const outcome = await deliverTemplateToCandidate(tpl, candidate);
    if (outcome === 'sent') sent += 1;
    else if (outcome === 'failed') failed += 1;
  }

  return { sent, failed };
}

/**
 * Background scheduler sweep: evaluates ALL active email rules (immediate + delayed)
 * against results from the last 60 days that haven't been sent yet.
 */
export async function processDueScheduledEmails(nowDate = new Date()): Promise<{
  skippedReason?: string;
  evaluatedTemplates: number;
  sent: number;
  failed: number;
}> {
  const cfg = getSmtpConfig();
  if (!cfg.enabled && !customTransportForTests) {
    return { skippedReason: 'smtp_disabled', evaluatedTemplates: 0, sent: 0, failed: 0 };
  }

  if (isProcessingQueue) {
    return { skippedReason: 'already_running', evaluatedTemplates: 0, sent: 0, failed: 0 };
  }

  isProcessingQueue = true;
  let sent = 0;
  let failed = 0;
  let evaluatedTemplates = 0;

  try {
    const templates = db
      .prepare('SELECT * FROM email_templates WHERE active = 1 ORDER BY created_at ASC')
      .all() as EmailTemplateRow[];

    evaluatedTemplates = templates.length;
    if (templates.length === 0) {
      return { evaluatedTemplates: 0, sent: 0, failed: 0 };
    }

    const nowMs = nowDate.getTime();
    const candidates = db
      .prepare(
        `SELECT r.id as result_id,
                r.session_id,
                r.total_questions,
                r.correct_answers,
                r.accuracy,
                r.report_json,
                r.is_unlocked,
                r.created_at as result_created_at,
                u.id as user_id,
                u.name as user_name,
                u.email as user_email,
                (SELECT p.paid_at FROM payments p WHERE p.result_id = r.id AND p.status = 'paid' ORDER BY p.paid_at DESC LIMIT 1) as paid_at
         FROM results r
         JOIN test_sessions ts ON ts.id = r.session_id
         JOIN users u ON u.id = ts.user_id
         WHERE u.active = 1
           AND r.created_at >= datetime('now', '-60 days')
         ORDER BY r.created_at DESC
         LIMIT 500`
      )
      .all() as CandidateResultRow[];

    for (const tpl of templates) {
      for (const candidate of candidates) {
        if (!isCandidateDueForTemplate(tpl, candidate, nowMs)) continue;

        // Skip if already logged as sent (or failed in the last 30 minutes to avoid tight retry storms)
        const existing = db
          .prepare('SELECT status, sent_at FROM email_logs WHERE template_id = ? AND result_id = ?')
          .get(tpl.id, candidate.result_id) as { status: string; sent_at: string } | undefined;

        if (existing?.status === 'sent') continue;
        if (existing?.status === 'failed') {
          const lastAttemptMs = parseSqliteDateMs(existing.sent_at);
          if (lastAttemptMs !== null && nowMs - lastAttemptMs < 30 * 60 * 1000) {
            continue;
          }
        }

        const outcome = await deliverTemplateToCandidate(tpl, candidate);
        if (outcome === 'sent') sent += 1;
        else if (outcome === 'failed') failed += 1;
      }
    }

    return { evaluatedTemplates, sent, failed };
  } finally {
    isProcessingQueue = false;
  }
}

export function startEmailScheduler(intervalMs = 60_000): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    void processDueScheduledEmails().catch((err) => {
      logError('emailService.scheduler', err);
    });
  }, intervalMs);
  schedulerTimer.unref();
}

export function stopEmailScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
