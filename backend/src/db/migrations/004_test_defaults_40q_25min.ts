import type Database from 'better-sqlite3';
import type { Migration } from './001_initial_schema';

export const migration004TestDefaults40Questions25Min: Migration = {
  version: 4,
  name: '004_test_defaults_40q_25min',
  up(db: Database.Database) {
    // Update defaults to 40 questions and 25 minutes
    db.prepare(
      `INSERT INTO settings (key, value) VALUES ('questions_per_test', '40')
       ON CONFLICT(key) DO UPDATE SET value = '40' WHERE value = '20'`
    ).run();

    db.prepare(
      `INSERT INTO settings (key, value) VALUES ('test_duration_minutes', '25')
       ON CONFLICT(key) DO UPDATE SET value = '25' WHERE value = '20'`
    ).run();
  },
};
