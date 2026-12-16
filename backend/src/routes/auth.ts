import { Router, Response } from 'express';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { z } from 'zod';
import { db } from '../db/database';
import {
  authenticate,
  AuthRequest,
  clearAnonCookie,
  clearAuthCookie,
  getAnonTokenFromRequest,
  hashAnonymousToken,
  setAuthCookie,
  signToken,
} from '../middleware/auth';
import { loginRateLimiter, registerRateLimiter } from '../middleware/rateLimit';
import { deleteCachedReportPdf } from '../services/pdfReport';
import { triggerImmediateEmailsForResult } from '../services/emailService';

const router = Router();

const emailValidator = z
  .string()
  .trim()
  .toLowerCase()
  .email('Informe um endereço de e-mail válido.')
  .max(160);

const optionalAgeSchema = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    return Number.isNaN(num) ? NaN : Math.trunc(num);
  })
  .refine(
    (val) => val === null || (!Number.isNaN(val) && val >= 13 && val <= 120),
    'Informe uma idade válida entre 13 e 120 anos.'
  );

const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Informe seu nome completo (mínimo 2 caracteres).')
    .max(120, 'O nome deve ter no máximo 120 caracteres.'),
  email: emailValidator,
  password: z
    .string()
    .min(6, 'A senha deve ter pelo menos 6 caracteres.')
    .max(100, 'A senha deve ter no máximo 100 caracteres.'),
  age: optionalAgeSchema,
  cpf: z.string().trim().max(20).optional().default(''),
  phone: z.string().trim().max(20).optional().default(''),
});

const loginSchema = z.object({
  email: emailValidator,
  password: z.string().min(1, 'Informe sua senha.'),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Nome inválido.').max(120),
  age: optionalAgeSchema,
  cpf: z.string().trim().max(20).optional().default(''),
  phone: z.string().trim().max(20).optional().default(''),
});

const updatePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Informe sua senha atual.'),
  newPassword: z
    .string()
    .min(6, 'A nova senha deve ter pelo menos 6 caracteres.')
    .max(100, 'A nova senha deve ter no máximo 100 caracteres.'),
});

function claimOwnedAnonymousSessions(userId: string, req: AuthRequest, res: Response): number {
  const rawAnonToken = getAnonTokenFromRequest(req);
  if (!rawAnonToken) return 0;

  const tokenHash = hashAnonymousToken(rawAnonToken);

  const claimTx = db.transaction(() => {
    const ownedSessions = db
      .prepare(
        `SELECT id FROM test_sessions
         WHERE user_id IS NULL AND anonymous_token_hash = ?`
      )
      .all(tokenHash) as Array<{ id: string }>;

    if (ownedSessions.length === 0) return [] as string[];

    // Bind anonymous sessions to the authenticated user & clear anonymous_token_hash
    const updateSession = db.prepare(
      `UPDATE test_sessions
       SET user_id = ?, anonymous_token_hash = NULL
       WHERE id = ? AND user_id IS NULL AND anonymous_token_hash = ?`
    );

    // Also bind any payments created for those anonymous sessions' results
    const updatePayments = db.prepare(
      `UPDATE payments
       SET user_id = ?, updated_at = datetime('now')
       WHERE user_id IS NULL
         AND result_id IN (SELECT id FROM results WHERE session_id = ?)`
    );

    for (const s of ownedSessions) {
      updateSession.run(userId, s.id, tokenHash);
      updatePayments.run(userId, s.id);
    }

    return ownedSessions.map((s) => s.id);
  });

  const claimedSessionIds = claimTx();
  if (claimedSessionIds.length > 0) {
    clearAnonCookie(res);

    // Fire immediate post-test emails for any completed results just bound to this account
    for (const sid of claimedSessionIds) {
      const resRow = db
        .prepare('SELECT id FROM results WHERE session_id = ? LIMIT 1')
        .get(sid) as { id: string } | undefined;
      if (resRow) {
        void triggerImmediateEmailsForResult(resRow.id, 'test_completed');
      }
    }
  }
  return claimedSessionIds.length;
}

router.post('/register', registerRateLimiter, async (req: AuthRequest, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos.' });
    return;
  }

  const { name, email, password, age, cpf, phone } = parsed.data;
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail.' });
    return;
  }

  const id = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(password, 12);
  const cleanCpf = cpf.replace(/\D/g, '');
  const cleanPhone = phone.replace(/\D/g, '');

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, age, cpf, phone, role, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'user', 1)`
  ).run(id, name, email, passwordHash, age, cleanCpf, cleanPhone);

  const claimedSessions = claimOwnedAnonymousSessions(id, req, res);

  const token = signToken({ id, role: 'user' });
  setAuthCookie(res, token);

  res.status(201).json({
    user: {
      id,
      name,
      email,
      age,
      cpf: cleanCpf,
      phone: cleanPhone,
      role: 'user',
    },
    claimedSessions,
  });
});

router.post('/login', loginRateLimiter, async (req: AuthRequest, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Credenciais inválidas.' });
    return;
  }

  const { email, password } = parsed.data;
  const user = db
    .prepare(
      `SELECT id, name, email, password_hash, age, cpf, phone, role, active
       FROM users WHERE email = ?`
    )
    .get(email) as
    | {
        id: string;
        name: string;
        email: string;
        password_hash: string;
        age: number | null;
        cpf: string;
        phone: string;
        role: 'user' | 'admin';
        active: number;
      }
    | undefined;

  if (!user) {
    res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    return;
  }

  if (!user.active) {
    res.status(403).json({ error: 'Esta conta está desativada. Entre em contato com o suporte.' });
    return;
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    return;
  }

  const claimedSessions = claimOwnedAnonymousSessions(user.id, req, res);

  const token = signToken({ id: user.id, role: user.role });
  setAuthCookie(res, token);

  res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      age: user.age,
      cpf: user.cpf,
      phone: user.phone,
      role: user.role,
    },
    claimedSessions,
  });
});

router.post('/logout', (_req, res: Response) => {
  clearAuthCookie(res);
  res.json({ message: 'Logout realizado com sucesso.' });
});

router.get('/me', authenticate, (req: AuthRequest, res: Response) => {
  const user = req.user!;
  const payments = db
    .prepare(
      `SELECT id, result_id, billing_type, amount_cents, currency, status, paid_at, created_at, is_demo
       FROM payments
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all(user.id);

  res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      age: user.age,
      cpf: user.cpf,
      phone: user.phone,
      role: user.role,
    },
    payments,
  });
});

router.put('/profile', authenticate, (req: AuthRequest, res: Response) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos.' });
    return;
  }

  const user = req.user!;
  const cleanCpf = parsed.data.cpf.replace(/\D/g, '');
  const cleanPhone = parsed.data.phone.replace(/\D/g, '');

  db.prepare(
    `UPDATE users
     SET name = ?, age = ?, cpf = ?, phone = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(parsed.data.name, parsed.data.age, cleanCpf, cleanPhone, user.id);

  res.json({
    user: {
      id: user.id,
      name: parsed.data.name,
      email: user.email,
      age: parsed.data.age,
      cpf: cleanCpf,
      phone: cleanPhone,
      role: user.role,
    },
  });
});

router.put('/password', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = updatePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos.' });
    return;
  }

  const user = req.user!;
  const row = db
    .prepare('SELECT password_hash FROM users WHERE id = ?')
    .get(user.id) as { password_hash: string };

  const valid = await bcrypt.compare(parsed.data.currentPassword, row.password_hash);
  if (!valid) {
    res.status(400).json({ error: 'Senha atual incorreta.' });
    return;
  }

  const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    newHash,
    user.id
  );

  res.json({ message: 'Senha atualizada com sucesso.' });
});

// LGPD Account & Personal Data Deletion Request (preserves anonymized financial payment records per legal obligation)
const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Informe sua senha atual para confirmar a exclusão.'),
  reason: z.string().trim().max(300).optional().default(''),
});

router.post('/delete-account', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = deleteAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos.' });
    return;
  }

  const user = req.user!;
  const userRow = db
    .prepare('SELECT password_hash, role FROM users WHERE id = ?')
    .get(user.id) as { password_hash: string; role: string } | undefined;

  if (!userRow) {
    res.status(404).json({ error: 'Conta não encontrada.' });
    return;
  }

  const valid = await bcrypt.compare(parsed.data.password, userRow.password_hash);
  if (!valid) {
    res.status(400).json({ error: 'Senha incorreta. A exclusão não foi realizada.' });
    return;
  }

  // Prevent removing the last remaining active admin account
  if (userRow.role === 'admin') {
    const adminCount = (
      db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND active = 1").get() as {
        c: number;
      }
    ).c;
    if (adminCount <= 1) {
      res.status(400).json({
        error: 'Não é possível excluir a única conta de administrador ativa.',
      });
      return;
    }
  }

  // Find user's results to purge cached private PDFs from disk
  const userResults = db
    .prepare(
      `SELECT r.id, r.session_id,
              (SELECT COUNT(*) FROM payments p WHERE p.result_id = r.id) as pay_count
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE ts.user_id = ?`
    )
    .all(user.id) as Array<{ id: string; session_id: string; pay_count: number }>;

  const userIdHash = hashAnonymousToken(user.id);

  const tx = db.transaction(() => {
    const paymentCountRow = db
      .prepare(
        `SELECT COUNT(*) as c FROM payments
         WHERE user_id = ?
            OR result_id IN (
              SELECT r.id FROM results r
              JOIN test_sessions ts ON ts.id = r.session_id
              WHERE ts.user_id = ?
            )`
      )
      .get(user.id, user.id) as { c: number };

    // 1. Preserve financial payment records as required by fiscal/legal obligations,
    //    scrubbing direct personal identifiers and detaching user_id
    db.prepare(
      `UPDATE payments
       SET user_id = NULL,
           customer_name = 'Conta excluída (LGPD)',
           customer_email = 'anonimizado@lgpd.local',
           customer_cpf = '',
           updated_at = datetime('now')
       WHERE user_id = ?
          OR result_id IN (
            SELECT r.id FROM results r
            JOIN test_sessions ts ON ts.id = r.session_id
            WHERE ts.user_id = ?
          )`
    ).run(user.id, user.id);

    // 2. Delete sessions that have NO financial payment records
    db.prepare(
      `DELETE FROM test_sessions
       WHERE user_id = ?
         AND id NOT IN (
           SELECT r.session_id FROM results r
           JOIN payments p ON p.result_id = r.id
         )`
    ).run(user.id);

    // 3. Detach remaining sessions tied to retained financial records so they are completely anonymized
    db.prepare(
      `UPDATE test_sessions
       SET user_id = NULL, anonymous_token_hash = NULL
       WHERE user_id = ?`
    ).run(user.id);

    // 4. Record anonymized audit entry for the deletion request
    db.prepare(
      `INSERT INTO account_deletion_requests (id, user_id_hash, reason, retained_payments_count)
       VALUES (?, ?, ?, ?)`
    ).run(crypto.randomUUID(), userIdHash, parsed.data.reason, paymentCountRow.c);

    // 5. Permanently delete personal user record
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);

    return paymentCountRow.c;
  });

  const retainedPaymentsCount = tx();

  // Remove private cached PDF files for this user's results
  for (const r of userResults) {
    deleteCachedReportPdf(r.id);
  }

  clearAuthCookie(res);
  clearAnonCookie(res);

  res.json({
    deleted: true,
    retainedPaymentsCount,
    message:
      retainedPaymentsCount > 0
        ? `Sua conta e seus dados pessoais foram excluídos. ${retainedPaymentsCount} registro(s) financeiro(s) foram mantidos de forma anonimizada para cumprimento de obrigação legal.`
        : 'Sua conta e todos os seus dados pessoais foram excluídos permanentemente.',
  });
});

export default router;
