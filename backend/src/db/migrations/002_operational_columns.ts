import type Database from 'better-sqlite3';
import type { Migration } from './001_initial_schema';

export const migration002OperationalColumns: Migration = {
  version: 2,
  name: '002_operational_columns',
  up(db) {
    db.exec(`
      ALTER TABLE users ADD COLUMN cpf TEXT DEFAULT '';
      ALTER TABLE users ADD COLUMN phone TEXT DEFAULT '';
      ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1));
      ALTER TABLE users ADD COLUMN asaas_customer_id TEXT DEFAULT '';
      ALTER TABLE users ADD COLUMN updated_at TEXT NOT NULL DEFAULT (datetime('now'));

      ALTER TABLE results ADD COLUMN is_unlocked INTEGER NOT NULL DEFAULT 0 CHECK(is_unlocked IN (0, 1));

      ALTER TABLE payments ADD COLUMN billing_type TEXT NOT NULL DEFAULT 'PIX';
      ALTER TABLE payments ADD COLUMN invoice_url TEXT DEFAULT '';
      ALTER TABLE payments ADD COLUMN pix_qr_code TEXT DEFAULT '';
      ALTER TABLE payments ADD COLUMN pix_payload TEXT DEFAULT '';
      ALTER TABLE payments ADD COLUMN customer_name TEXT DEFAULT '';
      ALTER TABLE payments ADD COLUMN customer_email TEXT DEFAULT '';
      ALTER TABLE payments ADD COLUMN customer_cpf TEXT DEFAULT '';
      ALTER TABLE payments ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0 CHECK(is_demo IN (0, 1));
      ALTER TABLE payments ADD COLUMN updated_at TEXT NOT NULL DEFAULT (datetime('now'));
    `);
  },
};
