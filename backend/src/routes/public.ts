import { Router, Response } from 'express';
import { db, getSetting } from '../db/database';

const router = Router();

router.get('/config', (_req, res: Response) => {
  const categoryRows = db
    .prepare('SELECT category, COUNT(*) as count FROM questions WHERE active = 1 GROUP BY category')
    .all() as Array<{ category: string; count: number }>;

  const categoryCounts: Record<string, number> = {};
  let totalActiveQuestions = 0;
  for (const row of categoryRows) {
    categoryCounts[row.category] = row.count;
    totalActiveQuestions += row.count;
  }

  res.json({
    siteName: getSetting('site_name', 'IQ Test'),
    siteLogo: getSetting('site_logo', '/logo.png'),
    supportEmail: getSetting('support_email', 'suporte@cogniva.com.br'),
    reportPrice: parseFloat(getSetting('report_price', '29.90')),
    reportOriginalPrice: parseFloat(getSetting('report_original_price', '59.90')),
    testDurationMinutes: parseInt(getSetting('test_duration_minutes', '25'), 10) || 25,
    questionsPerTest: parseInt(getSetting('questions_per_test', '40'), 10) || 40,
    totalActiveQuestions,
    categoryCounts,
  });
});

// Return 3 real sanitized visual examples from SQLite for the Landing Page (never exposes correct_option_id!)
router.get('/landing-samples', (_req, res: Response) => {
  const sampleCategories = ['visual_matrix', 'visual_sequence', 'spatial_reasoning'];
  const getOne = db.prepare(
    `SELECT id, category, difficulty, question_type, question_text, question_image
     FROM questions
     WHERE active = 1 AND category = ? AND question_image IS NOT NULL
     ORDER BY difficulty ASC, id ASC
     LIMIT 1`
  );
  const getOpts = db.prepare(
    `SELECT id, option_text, option_image, display_order
     FROM question_options
     WHERE question_id = ?
     ORDER BY display_order ASC`
  );

  const samples = [];
  for (const cat of sampleCategories) {
    const q = getOne.get(cat) as
      | {
          id: string;
          category: string;
          difficulty: number;
          question_type: string;
          question_text: string;
          question_image: string | null;
        }
      | undefined;

    if (q) {
      const opts = getOpts.all(q.id) as Array<{
        id: string;
        option_text: string;
        option_image: string | null;
        display_order: number;
      }>;
      samples.push({
        id: q.id,
        category: q.category,
        difficulty: q.difficulty,
        questionType: q.question_type,
        questionText: q.question_text,
        questionImage: q.question_image,
        options: opts.map((o) => ({
          id: o.id,
          optionText: o.option_text,
          optionImage: o.option_image,
          displayOrder: o.display_order,
        })),
      });
    }
  }

  res.json({ samples });
});

export default router;
