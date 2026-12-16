import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { config } from '../config';

async function runOnlineBackup(): Promise<void> {
  const targetFile = process.argv[2];
  if (!targetFile) {
    console.error('Uso: tsx src/scripts/backup.ts <caminho-destino-database.db>');
    process.exit(1);
  }

  if (!fs.existsSync(config.databasePath)) {
    console.error(`[Backup] Banco de dados não encontrado em: ${config.databasePath}`);
    process.exit(1);
  }

  const targetDir = path.dirname(path.resolve(targetFile));
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const sourceDb = new Database(config.databasePath, { readonly: true });
  try {
    await sourceDb.backup(path.resolve(targetFile));
    console.log(`[Backup] Snapshot consistente do SQLite gerado em: ${path.resolve(targetFile)}`);
  } finally {
    sourceDb.close();
  }
}

runOnlineBackup()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Backup] Erro ao criar snapshot do SQLite:', err);
    process.exit(1);
  });
