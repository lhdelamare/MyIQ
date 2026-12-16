import type Database from 'better-sqlite3';

export interface Migration {
  version: number;
  name: string;
  up: (db: Database.Database) => void;
}

export const migration001InitialSchema: Migration = {
  version: 1,
  name: '001_initial_schema',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        age INTEGER DEFAULT NULL CHECK(age IS NULL OR (age >= 13 AND age <= 120)),
        role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS questions (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL CHECK(category IN ('padroes', 'numerico', 'logico', 'espacial')),
        difficulty INTEGER NOT NULL CHECK(difficulty BETWEEN 1 AND 5),
        question_type TEXT NOT NULL DEFAULT 'multiple_choice' CHECK(question_type IN ('multiple_choice', 'visual_matrix', 'sequence', 'spatial')),
        question_text TEXT NOT NULL,
        question_image TEXT DEFAULT NULL,
        correct_option_id TEXT DEFAULT NULL,
        explanation TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS question_options (
        id TEXT PRIMARY KEY,
        question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
        option_text TEXT NOT NULL,
        option_image TEXT DEFAULT NULL,
        display_order INTEGER NOT NULL DEFAULT 0,
        UNIQUE(question_id, display_order)
      );

      CREATE TABLE IF NOT EXISTS test_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
        anonymous_token_hash TEXT DEFAULT NULL,
        status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress', 'completed', 'expired', 'abandoned')),
        started_at TEXT NOT NULL DEFAULT (datetime('now')),
        expires_at TEXT NOT NULL,
        completed_at TEXT DEFAULT NULL,
        total_time_seconds INTEGER NOT NULL DEFAULT 0 CHECK(total_time_seconds >= 0)
      );

      CREATE TABLE IF NOT EXISTS test_session_questions (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES test_sessions(id) ON DELETE CASCADE,
        question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
        display_order INTEGER NOT NULL,
        question_snapshot_json TEXT NOT NULL,
        UNIQUE(session_id, question_id),
        UNIQUE(session_id, display_order)
      );

      CREATE TABLE IF NOT EXISTS answers (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES test_sessions(id) ON DELETE CASCADE,
        question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
        selected_option_id TEXT DEFAULT NULL REFERENCES question_options(id) ON DELETE SET NULL,
        is_correct INTEGER NOT NULL DEFAULT 0 CHECK(is_correct IN (0, 1)),
        response_time_seconds INTEGER NOT NULL DEFAULT 0 CHECK(response_time_seconds >= 0),
        answered_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(session_id, question_id)
      );

      CREATE TABLE IF NOT EXISTS results (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL UNIQUE REFERENCES test_sessions(id) ON DELETE CASCADE,
        total_questions INTEGER NOT NULL CHECK(total_questions >= 0),
        correct_answers INTEGER NOT NULL CHECK(correct_answers >= 0),
        incorrect_answers INTEGER NOT NULL CHECK(incorrect_answers >= 0),
        unanswered_questions INTEGER NOT NULL CHECK(unanswered_questions >= 0),
        accuracy REAL NOT NULL CHECK(accuracy >= 0 AND accuracy <= 100),
        cognitive_score INTEGER NOT NULL CHECK(cognitive_score BETWEEN 70 AND 150),
        total_time_seconds INTEGER NOT NULL DEFAULT 0 CHECK(total_time_seconds >= 0),
        category_scores_json TEXT NOT NULL,
        difficulty_scores_json TEXT NOT NULL,
        report_json TEXT NOT NULL,
        scoring_version TEXT NOT NULL DEFAULT '1.0.0',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        user_id TEXT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
        result_id TEXT NOT NULL REFERENCES results(id) ON DELETE CASCADE,
        asaas_session_id TEXT DEFAULT '',
        assas_payment_id TEXT DEFAULT '',
        amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
        currency TEXT NOT NULL DEFAULT 'BRL',
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'failed', 'refunded', 'cancelled')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        paid_at TEXT DEFAULT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
      CREATE INDEX IF NOT EXISTS idx_questions_active_cat_diff ON questions(active, category, difficulty);
      CREATE INDEX IF NOT EXISTS idx_question_options_question ON question_options(question_id, display_order);
      CREATE INDEX IF NOT EXISTS idx_test_sessions_user ON test_sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_test_sessions_anon_hash ON test_sessions(anonymous_token_hash);
      CREATE INDEX IF NOT EXISTS idx_test_sessions_status ON test_sessions(status);
      CREATE INDEX IF NOT EXISTS idx_tsq_session ON test_session_questions(session_id, display_order);
      CREATE INDEX IF NOT EXISTS idx_answers_session ON answers(session_id);
      CREATE INDEX IF NOT EXISTS idx_answers_question ON answers(question_id);
      CREATE INDEX IF NOT EXISTS idx_results_session ON results(session_id);
      CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);
      CREATE INDEX IF NOT EXISTS idx_payments_result ON payments(result_id);
      CREATE INDEX IF NOT EXISTS idx_payments_assas_id ON payments(assas_payment_id);
      CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
    `);
  },
};
