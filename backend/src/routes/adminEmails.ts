import { Router, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { db } from '../db/database';
import { authenticate, AuthRequest, requireAdmin } from '../middleware/auth';
import {
  buildSampleEmailVariables,
  describeRulePtBr,
  EmailTemplateRow,
  getPublicSmtpConfig,
  processDueScheduledEmails,
  renderEmailContent,
  sanitizeEmailHtml,
  saveSmtpConfig,
  sendRawEmail,
  verifyAndTestSmtp,
} from '../services/emailService';

const router = Router();

router.use(authenticate, requireAdmin);

const templateSchema = z.object({
  name: z.string().trim().min(2, 'Informe um nome para o e-mail.').max(140),
  subject: z.string().trim().min(2, 'Informe o assunto do e-mail.').max(240),
  body_html: z.string().trim().min(5, 'Escreva o conteúdo do e-mail.').max(50_000),
  trigger_event: z.enum(['test_completed', 'payment_confirmed']),
  delay_value: z.coerce.number().int().min(0).max(3650).default(0),
  delay_unit: z.enum(['immediate', 'minutes', 'hours', 'days']).default('immediate'),
  payment_condition: z.enum(['any', 'unpaid_only', 'paid_only']).default('any'),
  active: z.boolean().default(true),
});

const smtpSchema = z.object({
  enabled: z.boolean(),
  host: z.string().trim().max(200).default(''),
  port: z.coerce.number().int().min(1).max(65535).default(587),
  secure: z.boolean().default(false),
  user: z.string().trim().max(200).default(''),
  pass: z.string().max(300).optional(),
  clearPassword: z.boolean().optional(),
  fromName: z.string().trim().max(120).default('IQ Test'),
  fromEmail: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'E-mail remetente inválido.')
    .default(''),
  replyTo: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'E-mail de resposta inválido.')
    .optional()
    .default(''),
});

// === LIST TEMPLATES ===
router.get('/templates', (_req: AuthRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM email_logs l WHERE l.template_id = t.id AND l.status = 'sent') as sent_count,
              (SELECT COUNT(*) FROM email_logs l WHERE l.template_id = t.id AND l.status = 'failed') as failed_count
       FROM email_templates t
       ORDER BY t.created_at ASC`
    )
    .all() as Array<EmailTemplateRow & { sent_count: number; failed_count: number }>;

  const templates = rows.map((row) => ({
    ...row,
    active: Boolean(row.active),
    rule_summary: describeRulePtBr(row),
  }));

  res.json({ templates });
});

// === CREATE TEMPLATE ===
router.post('/templates', (req: AuthRequest, res: Response) => {
  const parsed = templateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos.' });
    return;
  }

  const d = parsed.data;
  const delayValue = d.delay_unit === 'immediate' ? 0 : d.delay_value;
  const id = crypto.randomUUID();
  const safeHtml = sanitizeEmailHtml(d.body_html);

  db.prepare(
    `INSERT INTO email_templates (
      id, name, subject, body_html, trigger_event, delay_value, delay_unit, payment_condition, active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    d.name,
    d.subject,
    safeHtml,
    d.trigger_event,
    delayValue,
    d.delay_unit,
    d.payment_condition,
    d.active ? 1 : 0
  );

  const created = db.prepare('SELECT * FROM email_templates WHERE id = ?').get(id) as EmailTemplateRow;
  res.status(201).json({
    template: {
      ...created,
      active: Boolean(created.active),
      sent_count: 0,
      failed_count: 0,
      rule_summary: describeRulePtBr(created),
    },
  });
});

// === UPDATE TEMPLATE ===
router.put('/templates/:id', (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const existing = db.prepare('SELECT id FROM email_templates WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'E-mail não encontrado.' });
    return;
  }

  const parsed = templateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos.' });
    return;
  }

  const d = parsed.data;
  const delayValue = d.delay_unit === 'immediate' ? 0 : d.delay_value;
  const safeHtml = sanitizeEmailHtml(d.body_html);

  db.prepare(
    `UPDATE email_templates
     SET name = ?, subject = ?, body_html = ?, trigger_event = ?,
         delay_value = ?, delay_unit = ?, payment_condition = ?,
         active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    d.name,
    d.subject,
    safeHtml,
    d.trigger_event,
    delayValue,
    d.delay_unit,
    d.payment_condition,
    d.active ? 1 : 0,
    id
  );

  const updated = db.prepare('SELECT * FROM email_templates WHERE id = ?').get(id) as EmailTemplateRow;
  res.json({
    template: {
      ...updated,
      active: Boolean(updated.active),
      rule_summary: describeRulePtBr(updated),
    },
  });
});

// === TOGGLE ACTIVE / INACTIVE ===
router.patch('/templates/:id/status', (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const active = Boolean(req.body?.active);
  const info = db
    .prepare("UPDATE email_templates SET active = ?, updated_at = datetime('now') WHERE id = ?")
    .run(active ? 1 : 0, id);

  if (info.changes === 0) {
    res.status(404).json({ error: 'E-mail não encontrado.' });
    return;
  }

  res.json({ id, active, message: active ? 'E-mail ativado.' : 'E-mail desativado.' });
});

// === DELETE TEMPLATE ===
router.delete('/templates/:id', (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const info = db.prepare('DELETE FROM email_templates WHERE id = ?').run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'E-mail não encontrado.' });
    return;
  }
  res.json({ deleted: true });
});

// === RENDER PREVIEW (works with unsaved draft or existing template) ===
router.post('/preview', (req: AuthRequest, res: Response) => {
  const subject = String(req.body?.subject || 'Prévia do e-mail');
  const bodyHtml = String(req.body?.body_html || '');
  const rendered = renderEmailContent({ subject, body_html: bodyHtml }, buildSampleEmailVariables());
  res.json(rendered);
});

// === SEND TEST EMAIL FOR A TEMPLATE ===
router.post('/templates/:id/send-test', async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const toEmail = String(req.body?.toEmail || '').trim();
  if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
    res.status(400).json({ error: 'Informe um endereço de e-mail válido para o envio de teste.' });
    return;
  }

  const tpl = db.prepare('SELECT * FROM email_templates WHERE id = ?').get(id) as
    | EmailTemplateRow
    | undefined;
  if (!tpl) {
    res.status(404).json({ error: 'E-mail não encontrado.' });
    return;
  }

  try {
    const rendered = renderEmailContent(tpl, buildSampleEmailVariables());
    await sendRawEmail({
      to: toEmail,
      subject: `[TESTE] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
    });
    res.json({ sent: true, message: `E-mail de teste enviado para ${toEmail}.` });
  } catch (err: any) {
    res.status(400).json({
      error: err?.message || 'Não foi possível enviar o e-mail de teste. Verifique o servidor SMTP.',
    });
  }
});

// === SMTP CONFIGURATION ===
router.get('/smtp', (_req: AuthRequest, res: Response) => {
  res.json({ smtp: getPublicSmtpConfig() });
});

router.put('/smtp', (req: AuthRequest, res: Response) => {
  const parsed = smtpSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Configuração SMTP inválida.' });
    return;
  }

  const d = parsed.data;
  if (d.enabled && (!d.host || !d.fromEmail)) {
    res.status(400).json({
      error: 'Para ativar o envio SMTP, informe o servidor (Host) e o e-mail remetente.',
    });
    return;
  }

  const saved = saveSmtpConfig(d);
  res.json({ smtp: saved, message: 'Configurações de SMTP salvas com sucesso.' });
});

router.post('/smtp/test', async (req: AuthRequest, res: Response) => {
  const targetEmail = String(req.body?.toEmail || '').trim();
  if (targetEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    res.status(400).json({ error: 'Informe um endereço de e-mail válido para o teste.' });
    return;
  }

  try {
    const result = await verifyAndTestSmtp(targetEmail || undefined);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({
      error: `Falha ao conectar no servidor SMTP: ${err?.message || 'Verifique host, porta, usuário e senha.'}`,
    });
  }
});

// === DELIVERY LOGS ===
router.get('/logs', (_req: AuthRequest, res: Response) => {
  const logs = db
    .prepare(
      `SELECT l.id, l.template_id, l.result_id, l.recipient_email, l.subject,
              l.status, l.error_message, l.sent_at,
              t.name as template_name
       FROM email_logs l
       LEFT JOIN email_templates t ON t.id = l.template_id
       ORDER BY l.sent_at DESC
       LIMIT 150`
    )
    .all();

  res.json({ logs });
});

// === MANUAL QUEUE TRIGGER ===
router.post('/process-now', async (_req: AuthRequest, res: Response) => {
  try {
    const summary = await processDueScheduledEmails();
    res.json({ summary });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erro ao processar fila de e-mails.' });
  }
});

export default router;
