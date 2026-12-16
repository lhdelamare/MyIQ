import { db } from '../database';
import { migration001InitialSchema, Migration } from './001_initial_schema';
import { migration002OperationalColumns } from './002_operational_columns';
import { migration003FiveCategoriesAndFormats } from './003_five_categories_and_question_formats';
import { migration004TestDefaults40Questions25Min } from './004_test_defaults_40q_25min';
import { migration005CognitiveScore0To100 } from './005_cognitive_score_0_100';
import { migration006AccountDeletionRequests } from './006_account_deletion_requests';
import { migration007EmailAutomation } from './007_email_automation';

const MIGRATIONS: Migration[] = [
  migration001InitialSchema,
  migration002OperationalColumns,
  migration003FiveCategoriesAndFormats,
  migration004TestDefaults40Questions25Min,
  migration005CognitiveScore0To100,
  migration006AccountDeletionRequests,
  migration007EmailAutomation,
];

export function runMigrations(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db
    .prepare('SELECT version FROM schema_migrations')
    .all() as Array<{ version: number }>;
  const appliedVersions = new Set(appliedRows.map((r) => r.version));

  const recordMigration = db.prepare(
    'INSERT INTO schema_migrations (version, name) VALUES (?, ?)'
  );

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    // Temporarily disable FK checks during schema table rebuilds (v3, v5), then verify integrity
    const needsFkBypass = migration.version === 3 || migration.version === 5;
    if (needsFkBypass) {
      db.pragma('foreign_keys = OFF');
    }

    try {
      const applyTx = db.transaction(() => {
        migration.up(db);
        recordMigration.run(migration.version, migration.name);
      });
      applyTx();
    } finally {
      if (needsFkBypass) {
        db.pragma('foreign_keys = ON');
        const fkErrors = db.pragma('foreign_key_check') as unknown[];
        if (fkErrors.length > 0) {
          throw new Error(`Foreign key check failed after migration v${migration.version}`);
        }
      }
    }

    console.log(`[Migrations] Aplicada v${migration.version}: ${migration.name}`);
  }
}

if (require.main === module) {
  try {
    runMigrations();
    console.log('[Migrations] Todas as migrations estão atualizadas.');
    process.exit(0);
  } catch (err) {
    console.error('[Migrations] Erro ao executar migrations:', err);
    process.exit(1);
  }
}
