import type Database from 'better-sqlite3';
import type { Migration } from './001_initial_schema';

export const migration003FiveCategoriesAndFormats: Migration = {
  version: 3,
  name: '003_five_categories_and_question_formats',
  up(db: Database.Database) {
    // Rebuild questions table with the 5 official categories and 3 official formats
    db.exec(`
      CREATE TABLE questions_new (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL CHECK(category IN (
          'visual_matrix',
          'visual_sequence',
          'spatial_reasoning',
          'numerical_reasoning',
          'logical_reasoning'
        )),
        difficulty INTEGER NOT NULL CHECK(difficulty BETWEEN 1 AND 5),
        question_type TEXT NOT NULL DEFAULT 'text_text' CHECK(question_type IN (
          'text_text',
          'visual_text',
          'visual_visual'
        )),
        question_text TEXT NOT NULL,
        question_image TEXT DEFAULT NULL,
        correct_option_id TEXT DEFAULT NULL,
        explanation TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      INSERT INTO questions_new (
        id, category, difficulty, question_type, question_text,
        question_image, correct_option_id, explanation, active, created_at, updated_at
      )
      SELECT
        id,
        CASE category
          WHEN 'padroes' THEN 'visual_matrix'
          WHEN 'numerico' THEN 'numerical_reasoning'
          WHEN 'logico' THEN 'logical_reasoning'
          WHEN 'espacial' THEN 'spatial_reasoning'
          ELSE category
        END,
        difficulty,
        CASE
          WHEN question_type IN ('text_text', 'visual_text', 'visual_visual') THEN question_type
          WHEN question_image IS NOT NULL AND trim(question_image) != '' THEN 'visual_text'
          ELSE 'text_text'
        END,
        question_text,
        question_image,
        correct_option_id,
        explanation,
        active,
        created_at,
        updated_at
      FROM questions;

      DROP TABLE questions;
      ALTER TABLE questions_new RENAME TO questions;

      CREATE INDEX IF NOT EXISTS idx_questions_active_cat_diff
        ON questions(active, category, difficulty);
    `);
  },
};
