import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { z } from 'zod';
import { config } from '../config';
import { db } from '../db/database';
import { runMigrations } from '../db/migrations/migrator';

const adminEnvSchema = z.object({
  name: z.string().trim().min(2, 'ADMIN_NAME deve ter pelo menos 2 caracteres.'),
  email: z.string().trim().email('ADMIN_EMAIL deve ser um e-mail válido.').toLowerCase(),
  password: z.string().min(8, 'ADMIN_PASSWORD deve ter pelo menos 8 caracteres.'),
  age: z.number().int().min(13).max(120).nullable().optional(),
});

async function createFirstAdmin(): Promise<void> {
  runMigrations();

  const rawEmail = process.env.ADMIN_EMAIL || config.adminSeed.email;
  const rawPassword = process.env.ADMIN_PASSWORD || config.adminSeed.password;
  const rawName = process.env.ADMIN_NAME || config.adminSeed.name;
  const rawAge = process.env.ADMIN_AGE ? parseInt(process.env.ADMIN_AGE, 10) : config.adminSeed.age;

  const parsed = adminEnvSchema.safeParse({
    name: rawName,
    email: rawEmail,
    password: rawPassword,
    age: Number.isNaN(rawAge) ? null : rawAge,
  });

  if (!parsed.success) {
    console.error('[create-admin] Erro de validação:', parsed.error.issues[0]?.message);
    process.exit(1);
  }

  const { name, email, password, age } = parsed.data;
  const passwordHash = await bcrypt.hash(password, 12);

  const existing = db
    .prepare('SELECT id, role FROM users WHERE email = ?')
    .get(email) as { id: string; role: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE users
       SET name = ?, password_hash = ?, age = COALESCE(?, age), role = 'admin', active = 1, updated_at = datetime('now')
       WHERE id = ?`
    ).run(name, passwordHash, age ?? null, existing.id);
    console.log(`[create-admin] Administrador existente atualizado: ${email}`);
  } else {
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, age, role, active)
       VALUES (?, ?, ?, ?, ?, 'admin', 1)`
    ).run(crypto.randomUUID(), name, email, passwordHash, age ?? null);
    console.log(`[create-admin] Primeiro administrador criado com sucesso: ${email}`);
  }
}

createFirstAdmin()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[create-admin] Falha:', err);
    process.exit(1);
  });
