import type Database from 'better-sqlite3';
import type { Migration } from './001_initial_schema';

export const migration005CognitiveScore0To100: Migration = {
  version: 5,
  name: '005_cognitive_score_0_100',
  up(db: Database.Database) {
    db.exec(`
      CREATE TABLE results_new (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL UNIQUE REFERENCES test_sessions(id) ON DELETE CASCADE,
        total_questions INTEGER NOT NULL CHECK(total_questions >= 0),
        correct_answers INTEGER NOT NULL CHECK(correct_answers >= 0),
        incorrect_answers INTEGER NOT NULL CHECK(incorrect_answers >= 0),
        unanswered_questions INTEGER NOT NULL CHECK(unanswered_questions >= 0),
        accuracy REAL NOT NULL CHECK(accuracy >= 0 AND accuracy <= 100),
        cognitive_score REAL NOT NULL CHECK(cognitive_score >= 0 AND cognitive_score <= 100),
        total_time_seconds INTEGER NOT NULL DEFAULT 0 CHECK(total_time_seconds >= 0),
        category_scores_json TEXT NOT NULL,
        difficulty_scores_json TEXT NOT NULL,
        report_json TEXT NOT NULL,
        scoring_version TEXT NOT NULL DEFAULT '3.0.0',
        is_unlocked INTEGER NOT NULL DEFAULT 0 CHECK(is_unlocked IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      INSERT INTO results_new (
        id, session_id, total_questions, correct_answers, incorrect_answers,
        unanswered_questions, accuracy, cognitive_score, total_time_seconds,
        category_scores_json, difficulty_scores_json, report_json,
        scoring_version, is_unlocked, created_at
      )
      SELECT
        id, session_id, total_questions, correct_answers, incorrect_answers,
        unanswered_questions, accuracy,
        CASE
          WHEN cognitive_score > 100 THEN accuracy
          WHEN cognitive_score < 0 THEN 0
          ELSE cognitive_score
        END,
        total_time_seconds,
        category_scores_json, difficulty_scores_json, report_json,
        scoring_version, is_unlocked, created_at
      FROM results;

      DROP TABLE results;
      ALTER TABLE results_new RENAME TO results;

      CREATE INDEX IF NOT EXISTS idx_results_session ON results(session_id);
    `);
  },
};
