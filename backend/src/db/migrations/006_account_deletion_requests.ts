import type Database from 'better-sqlite3';
import type { Migration } from './001_initial_schema';

export const migration006AccountDeletionRequests: Migration = {
  version: 6,
  name: '006_account_deletion_requests',
  up(db: Database.Database) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS account_deletion_requests (
        id TEXT PRIMARY KEY,
        user_id_hash TEXT NOT NULL,
        reason TEXT DEFAULT '',
        retained_payments_count INTEGER NOT NULL DEFAULT 0,
        requested_at TEXT NOT NULL DEFAULT (datetime('now')),
        processed_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_deletion_requests_date
        ON account_deletion_requests(requested_at);
    `);
  },
};
