import { Router, Response } from 'express';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { db, getAllSettings, setSetting } from '../db/database';
import { authenticate, AuthRequest, requireAdmin } from '../middleware/auth';
import { getAsaasConfig, getAsaasPayment, mapAsaasStatusToLocal } from '../services/asaas';
import {
  duplicateLocalImageUrl,
  MAX_IMAGE_SIZE_BYTES,
  saveSanitizedSvgString,
  validateAndSaveUploadedImage,
} from '../services/imageUpload';
import {
  EvaluatedQuestionItem,
  generateCognitiveReport,
  HistoricalReportVersion,
} from '../services/reportGenerator';
import { deleteCachedReportPdf } from '../services/pdfReport';
import { formatPercentPtBr, formatScorePtBr } from '../services/formatters';
import type { FrozenQuestionSnapshot } from './test';

const router = Router();

router.use(authenticate, requireAdmin);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
});

const CATEGORIES = [
  'visual_matrix',
  'visual_sequence',
  'spatial_reasoning',
  'numerical_reasoning',
  'logical_reasoning',
] as const;

const QUESTION_TYPES = ['text_text', 'visual_text', 'visual_visual'] as const;

const optionInputSchema = z.object({
  optionText: z.string().trim().max(300).optional().default(''),
  optionImage: z.string().trim().max(200000).nullable().optional().default(null),
});

const rawQuestionSchema = z.object({
  category: z.enum(CATEGORIES, {
    errorMap: () => ({ message: 'Categoria inválida.' }),
  }),
  difficulty: z.coerce.number().int().min(1, 'Dificuldade mínima é 1.').max(5, 'Dificuldade máxima é 5.'),
  questionType: z.enum(QUESTION_TYPES, {
    errorMap: () => ({ message: 'Tipo de pergunta inválido (text_text, visual_text ou visual_visual).' }),
  }),
  questionText: z
    .string()
    .trim()
    .min(3, 'Informe um enunciado curto (mín. 3 caracteres).')
    .max(280, 'O enunciado deve ser curto (máx. 280 caracteres).'),
  questionImage: z.string().trim().max(200000).nullable().optional().default(null),
  options: z.array(optionInputSchema).length(4, 'Cada pergunta deve ter exatamente 4 alternativas.'),
  correctIndex: z.coerce.number().int().min(0, 'Selecione a alternativa correta (A a D).').max(3, 'Selecione a alternativa correta (A a D).'),
  explanation: z
    .string()
    .trim()
    .min(5, 'Informe uma explicação para a resposta correta (mín. 5 caracteres).')
    .max(800, 'Explicação muito longa (máx. 800 caracteres).'),
  active: z.boolean().optional().default(true),
});

function normalizeImageField(value: string | null | undefined): string | null {
  if (!value || !value.trim()) return null;
  const trimmed = value.trim();

  // Allow inline SVG string (especially during JSON import) -> sanitize & persist in backend/uploads/questions
  if (/<svg[\s>]/i.test(trimmed)) {
    return saveSanitizedSvgString(trimmed);
  }

  // Only allow local uploaded images under /uploads/questions/
  if (/^\/uploads\/questions\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }

  throw new Error('Caminho de imagem inválido. Faça upload da imagem ou forneça um SVG válido.');
}

function validateAndNormalizeQuestion(input: unknown) {
  const parsed = rawQuestionSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Dados da pergunta incompletos ou inválidos.');
  }

  const d = parsed.data;
  const questionImage = normalizeImageField(d.questionImage);
  const options = d.options.map((opt) => ({
    optionText: opt.optionText.trim(),
    optionImage: normalizeImageField(opt.optionImage),
  }));

  // Format-specific completeness validation
  if (d.questionType === 'visual_text' || d.questionType === 'visual_visual') {
    if (!questionImage) {
      throw new Error('Perguntas visuais exigem uma imagem principal.');
    }
  }

  options.forEach((opt, idx) => {
    const letter = String.fromCharCode(65 + idx);
    if (!opt.optionText && !opt.optionImage) {
      throw new Error(`Alternativa ${letter} não pode estar vazia.`);
    }
    if ((d.questionType === 'text_text' || d.questionType === 'visual_text') && !opt.optionText) {
      throw new Error(`Alternativa ${letter} exige texto neste formato.`);
    }
    if (d.questionType === 'visual_visual' && !opt.optionImage) {
      throw new Error(`Alternativa ${letter} exige imagem no formato visual com alternativas visuais.`);
    }
  });

  // Ensure all 4 options are distinct
  const signatures = new Set<string>();
  for (const opt of options) {
    const sig = `${opt.optionText.toLowerCase()}||${opt.optionImage || ''}`;
    if (signatures.has(sig)) {
      throw new Error('As 4 alternativas devem ser distintas entre si.');
    }
    signatures.add(sig);
  }

  return {
    category: d.category,
    difficulty: d.difficulty,
    questionType: d.questionType,
    questionText: d.questionText,
    questionImage,
    options,
    correctIndex: d.correctIndex,
    explanation: d.explanation,
    active: d.active,
  };
}

function hydrateQuestion(row: any) {
  const opts = db
    .prepare(
      'SELECT id, option_text, option_image, display_order FROM question_options WHERE question_id = ? ORDER BY display_order ASC'
    )
    .all(row.id) as Array<{
    id: string;
    option_text: string;
    option_image: string | null;
    display_order: number;
  }>;

  const correctIndex = Math.max(
    0,
    opts.findIndex((o) => o.id === row.correct_option_id)
  );

  return {
    id: row.id,
    category: row.category,
    difficulty: row.difficulty,
    questionType: row.question_type,
    questionText: row.question_text,
    questionImage: row.question_image,
    correctOptionId: row.correct_option_id,
    correctIndex,
    options: opts.map((o) => ({
      id: o.id,
      optionText: o.option_text,
      optionImage: o.option_image,
      displayOrder: o.display_order,
    })),
    explanation: row.explanation,
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// === OVERVIEW DASHBOARD ===
router.get('/overview', (_req: AuthRequest, res: Response) => {
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const testsStarted = (
    db.prepare('SELECT COUNT(*) as c FROM test_sessions').get() as { c: number }
  ).c;
  const testsCompleted = (db.prepare('SELECT COUNT(*) as c FROM results').get() as { c: number }).c;
  const unlockedTests = (
    db.prepare('SELECT COUNT(*) as c FROM results WHERE is_unlocked = 1').get() as { c: number }
  ).c;
  const activeQuestions = (
    db.prepare('SELECT COUNT(*) as c FROM questions WHERE active = 1').get() as { c: number }
  ).c;

  const revenueRow = db
    .prepare(
      "SELECT COALESCE(SUM(amount_cents), 0) as total_cents, COUNT(*) as count FROM payments WHERE status = 'paid'"
    )
    .get() as { total_cents: number; count: number };

  const monthlyRevenueRow = db
    .prepare(
      `SELECT COALESCE(SUM(amount_cents), 0) as month_cents
       FROM payments
       WHERE status = 'paid'
         AND strftime('%Y-%m', COALESCE(paid_at, created_at)) = strftime('%Y-%m', 'now')`
    )
    .get() as { month_cents: number };

  const completionRate =
    testsStarted > 0 ? Number(((testsCompleted / testsStarted) * 100).toFixed(1)) : 0;
  const conversionRate =
    testsCompleted > 0 ? Number(((revenueRow.count / testsCompleted) * 100).toFixed(1)) : 0;

  const dailyTests = db
    .prepare(
      `SELECT substr(created_at, 1, 10) as day, COUNT(*) as tests, SUM(is_unlocked) as unlocked
       FROM results
       WHERE created_at >= date('now', '-13 days')
       GROUP BY day
       ORDER BY day ASC`
    )
    .all() as Array<{ day: string; tests: number; unlocked: number }>;

  const dailyRevenue = db
    .prepare(
      `SELECT substr(COALESCE(paid_at, created_at), 1, 10) as day, COALESCE(SUM(amount_cents), 0) as revenue_cents
       FROM payments
       WHERE status = 'paid' AND COALESCE(paid_at, created_at) >= date('now', '-13 days')
       GROUP BY day
       ORDER BY day ASC`
    )
    .all() as Array<{ day: string; revenue_cents: number }>;

  const revenueByDay = new Map(dailyRevenue.map((d) => [d.day, d.revenue_cents / 100]));
  const testsByDay = new Map(dailyTests.map((d) => [d.day, d]));

  const chartData = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (13 - i));
    const isoDay = d.toISOString().split('T')[0];
    const label = `${isoDay.slice(8, 10)}/${isoDay.slice(5, 7)}`;
    const t = testsByDay.get(isoDay);
    return {
      day: label,
      tests: t?.tests || 0,
      unlocked: t?.unlocked || 0,
      revenue: Number((revenueByDay.get(isoDay) || 0).toFixed(2)),
    };
  });

  const recentResults = db
    .prepare(
      `SELECT r.id, r.cognitive_score as score, r.report_json, r.is_unlocked, r.created_at,
              u.name as user_name, u.email as user_email
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       LEFT JOIN users u ON u.id = ts.user_id
       ORDER BY r.created_at DESC
       LIMIT 6`
    )
    .all()
    .map((r: any) => {
      const rep = JSON.parse(r.report_json);
      return {
        id: r.id,
        score: r.score,
        level_label: rep.classification?.label || rep.levelLabel || 'Desempenho',
        is_unlocked: r.is_unlocked,
        created_at: r.created_at,
        user_name: r.user_name,
        user_email: r.user_email,
      };
    });

  const recentPayments = db
    .prepare(
      `SELECT p.id, p.result_id, p.billing_type, p.amount_cents, p.status,
              p.customer_name, p.customer_email, p.is_demo, p.created_at
       FROM payments p
       ORDER BY p.created_at DESC
       LIMIT 6`
    )
    .all()
    .map((p: any) => ({
      ...p,
      amount: p.amount_cents / 100,
    }));

  res.json({
    kpis: {
      totalUsers,
      testsStarted,
      testsCompleted,
      completionRate,
      unlockedTests,
      activeQuestions,
      totalTests: testsCompleted,
      totalQuestions: activeQuestions,
      totalRevenue: Number((revenueRow.total_cents / 100).toFixed(2)),
      monthlyRevenue: Number((monthlyRevenueRow.month_cents / 100).toFixed(2)),
      paidOrders: revenueRow.count,
      conversionRate,
    },
    chartData,
    recentResults,
    recentPayments,
  });
});

// === QUESTIONS MANAGEMENT (Full CRUD, Upload, Duplicate, Toggle, Filter, Import/Export) ===

// Upload image (PNG, JPEG, WebP, or sanitized SVG -> backend/uploads/questions)
router.post('/questions/upload-image', (req: AuthRequest, res: Response) => {
  upload.single('image')(req, res, (multerErr: any) => {
    if (multerErr) {
      const msg =
        multerErr.code === 'LIMIT_FILE_SIZE'
          ? 'A imagem excede o limite máximo de 2 MB.'
          : multerErr.message || 'Erro ao receber arquivo.';
      res.status(400).json({ error: msg });
      return;
    }

    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'Nenhum arquivo de imagem enviado.' });
      return;
    }

    try {
      const saved = validateAndSaveUploadedImage(req.file.buffer);
      res.status(201).json(saved);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Arquivo de imagem inválido.' });
    }
  });
});

// Export questions as JSON (supports optional category & difficulty filters)
router.get('/questions/export', (req: AuthRequest, res: Response) => {
  const { category, difficulty } = req.query;
  const conditions: string[] = [];
  const params: any[] = [];

  if (typeof category === 'string' && category && category !== 'all') {
    conditions.push('category = ?');
    params.push(category);
  }
  if (typeof difficulty === 'string' && difficulty && difficulty !== 'all') {
    const diffNum = parseInt(difficulty, 10);
    if (!Number.isNaN(diffNum)) {
      conditions.push('difficulty = ?');
      params.push(diffNum);
    }
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM questions ${where} ORDER BY category ASC, difficulty ASC, created_at ASC`)
    .all(...params);

  const exported = rows.map((row) => {
    const h = hydrateQuestion(row);
    return {
      category: h.category,
      difficulty: h.difficulty,
      questionType: h.questionType,
      questionText: h.questionText,
      questionImage: h.questionImage,
      options: h.options.map((o) => ({
        optionText: o.optionText,
        optionImage: o.optionImage,
      })),
      correctIndex: h.correctIndex,
      explanation: h.explanation,
      active: h.active,
    };
  });

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cogniva-questions.json"');
  res.send(
    JSON.stringify(
      {
        version: '1.0',
        exportedAt: new Date().toISOString(),
        count: exported.length,
        questions: exported,
      },
      null,
      2
    )
  );
});

// Import questions from JSON (atomic transaction with full per-item validation)
router.post('/questions/import', (req: AuthRequest, res: Response) => {
  const rawList = Array.isArray(req.body) ? req.body : req.body?.questions;
  if (!Array.isArray(rawList) || rawList.length === 0) {
    res.status(400).json({ error: 'Envie um JSON contendo uma lista não vazia de perguntas.' });
    return;
  }
  if (rawList.length > 200) {
    res.status(400).json({ error: 'Limite máximo de 200 perguntas por importação.' });
    return;
  }

  const validated: ReturnType<typeof validateAndNormalizeQuestion>[] = [];
  const errors: Array<{ index: number; error: string }> = [];

  rawList.forEach((item, idx) => {
    try {
      validated.push(validateAndNormalizeQuestion(item));
    } catch (err: any) {
      errors.push({ index: idx + 1, error: err.message || 'Questão inválida.' });
    }
  });

  if (errors.length > 0) {
    res.status(400).json({
      error: `Falha na validação da importação (${errors.length} erro(s)). Nenhuma pergunta foi salva.`,
      details: errors.slice(0, 10),
    });
    return;
  }

  const insertQ = db.prepare(
    `INSERT INTO questions (
      id, category, difficulty, question_type, question_text,
      question_image, correct_option_id, explanation, active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertOpt = db.prepare(
    `INSERT INTO question_options (id, question_id, option_text, option_image, display_order)
     VALUES (?, ?, ?, ?, ?)`
  );

  const createdIds: string[] = [];
  const tx = db.transaction(() => {
    for (const d of validated) {
      const qId = `q-${crypto.randomUUID().slice(0, 8)}`;
      const optIds = d.options.map((_, idx) => `${qId}-opt-${idx}`);
      const correctOptionId = optIds[d.correctIndex];

      insertQ.run(
        qId,
        d.category,
        d.difficulty,
        d.questionType,
        d.questionText,
        d.questionImage,
        correctOptionId,
        d.explanation,
        d.active ? 1 : 0
      );
      d.options.forEach((opt, idx) => {
        insertOpt.run(optIds[idx], qId, opt.optionText, opt.optionImage, idx);
      });
      createdIds.push(qId);
    }
  });

  tx();
  res.status(201).json({
    importedCount: createdIds.length,
    ids: createdIds,
    message: `${createdIds.length} pergunta(s) importada(s) com sucesso.`,
  });
});

// List questions with server-side filters (category, difficulty, active, questionType, search)
router.get('/questions', (req: AuthRequest, res: Response) => {
  const { category, difficulty, active, questionType, search } = req.query;
  const conditions: string[] = [];
  const params: any[] = [];

  if (typeof category === 'string' && category && category !== 'all') {
    conditions.push('category = ?');
    params.push(category);
  }
  if (typeof difficulty === 'string' && difficulty && difficulty !== 'all') {
    const diffNum = parseInt(difficulty, 10);
    if (!Number.isNaN(diffNum)) {
      conditions.push('difficulty = ?');
      params.push(diffNum);
    }
  }
  if (typeof active === 'string' && (active === 'true' || active === 'false')) {
    conditions.push('active = ?');
    params.push(active === 'true' ? 1 : 0);
  }
  if (typeof questionType === 'string' && questionType && questionType !== 'all') {
    conditions.push('question_type = ?');
    params.push(questionType);
  }
  if (typeof search === 'string' && search.trim()) {
    conditions.push('(question_text LIKE ? OR explanation LIKE ?)');
    const like = `%${search.trim()}%`;
    params.push(like, like);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM questions ${where} ORDER BY category ASC, difficulty ASC, created_at DESC`)
    .all(...params);

  const questions = rows.map(hydrateQuestion);

  // Category summary counts across entire question bank
  const countsRows = db
    .prepare('SELECT category, COUNT(*) as total, SUM(active) as active_count FROM questions GROUP BY category')
    .all() as Array<{ category: string; total: number; active_count: number }>;

  res.json({ questions, summary: countsRows });
});

// View single question
router.get('/questions/:id', (req: AuthRequest, res: Response) => {
  const row = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.id);
  if (!row) {
    res.status(404).json({ error: 'Pergunta não encontrada.' });
    return;
  }
  res.json({ question: hydrateQuestion(row) });
});

// Create question
router.post('/questions', (req: AuthRequest, res: Response) => {
  let d: ReturnType<typeof validateAndNormalizeQuestion>;
  try {
    d = validateAndNormalizeQuestion(req.body);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
    return;
  }

  const questionId = `q-${crypto.randomUUID().slice(0, 8)}`;
  const optionIds = d.options.map((_, idx) => `${questionId}-opt-${idx}`);
  const correctOptionId = optionIds[d.correctIndex];

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO questions (
        id, category, difficulty, question_type, question_text,
        question_image, correct_option_id, explanation, active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      questionId,
      d.category,
      d.difficulty,
      d.questionType,
      d.questionText,
      d.questionImage,
      correctOptionId,
      d.explanation,
      d.active ? 1 : 0
    );

    const insertOpt = db.prepare(
      `INSERT INTO question_options (id, question_id, option_text, option_image, display_order)
       VALUES (?, ?, ?, ?, ?)`
    );
    d.options.forEach((opt, idx) => {
      insertOpt.run(optionIds[idx], questionId, opt.optionText, opt.optionImage, idx);
    });
  });

  tx();
  const created = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId);
  res.status(201).json({
    id: questionId,
    question: hydrateQuestion(created),
    message: 'Pergunta criada com sucesso.',
  });
});

// Update question IN-PLACE (preserves option IDs and NEVER modifies test_session_questions snapshots or historical results!)
router.put('/questions/:id', (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM questions WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Pergunta não encontrada.' });
    return;
  }

  let d: ReturnType<typeof validateAndNormalizeQuestion>;
  try {
    d = validateAndNormalizeQuestion(req.body);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
    return;
  }

  const existingOpts = db
    .prepare('SELECT id, display_order FROM question_options WHERE question_id = ? ORDER BY display_order ASC')
    .all(id) as Array<{ id: string; display_order: number }>;

  const tx = db.transaction(() => {
    const optionIds: string[] = [];

    if (existingOpts.length === 4) {
      const updateOpt = db.prepare(
        `UPDATE question_options
         SET option_text = ?, option_image = ?
         WHERE id = ? AND question_id = ?`
      );
      d.options.forEach((opt, idx) => {
        const optId = existingOpts[idx].id;
        updateOpt.run(opt.optionText, opt.optionImage, optId, id);
        optionIds.push(optId);
      });
    } else {
      db.prepare('DELETE FROM question_options WHERE question_id = ?').run(id);
      const insertOpt = db.prepare(
        `INSERT INTO question_options (id, question_id, option_text, option_image, display_order)
         VALUES (?, ?, ?, ?, ?)`
      );
      d.options.forEach((opt, idx) => {
        const optId = `${id}-opt-${crypto.randomUUID().slice(0, 6)}-${idx}`;
        insertOpt.run(optId, id, opt.optionText, opt.optionImage, idx);
        optionIds.push(optId);
      });
    }

    const correctOptionId = optionIds[d.correctIndex];
    db.prepare(
      `UPDATE questions
       SET category = ?, difficulty = ?, question_type = ?, question_text = ?,
           question_image = ?, correct_option_id = ?, explanation = ?,
           active = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.category,
      d.difficulty,
      d.questionType,
      d.questionText,
      d.questionImage,
      correctOptionId,
      d.explanation,
      d.active ? 1 : 0,
      id
    );
  });

  tx();
  const updated = db.prepare('SELECT * FROM questions WHERE id = ?').get(id);
  res.json({
    question: hydrateQuestion(updated),
    message: 'Pergunta atualizada com sucesso (resultados históricos preservados).',
  });
});

// Duplicate question (clones question, options, and local image files)
router.post('/questions/:id/duplicate', (req: AuthRequest, res: Response) => {
  const srcRow = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.id);
  if (!srcRow) {
    res.status(404).json({ error: 'Pergunta original não encontrada.' });
    return;
  }

  const src = hydrateQuestion(srcRow);
  const newId = `q-${crypto.randomUUID().slice(0, 8)}`;
  const clonedQuestionImage = duplicateLocalImageUrl(src.questionImage);
  const clonedOptions = src.options.map((opt, idx) => ({
    id: `${newId}-opt-${idx}`,
    optionText: opt.optionText,
    optionImage: duplicateLocalImageUrl(opt.optionImage),
    displayOrder: idx,
  }));
  const newCorrectOptionId = clonedOptions[src.correctIndex]?.id || clonedOptions[0]?.id || null;

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO questions (
        id, category, difficulty, question_type, question_text,
        question_image, correct_option_id, explanation, active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`
    ).run(
      newId,
      src.category,
      src.difficulty,
      src.questionType,
      src.questionText,
      clonedQuestionImage,
      newCorrectOptionId,
      src.explanation
    );

    const insertOpt = db.prepare(
      `INSERT INTO question_options (id, question_id, option_text, option_image, display_order)
       VALUES (?, ?, ?, ?, ?)`
    );
    for (const opt of clonedOptions) {
      insertOpt.run(opt.id, newId, opt.optionText, opt.optionImage, opt.displayOrder);
    }
  });

  tx();
  const created = db.prepare('SELECT * FROM questions WHERE id = ?').get(newId);
  res.status(201).json({
    question: hydrateQuestion(created),
    message: 'Pergunta duplicada como inativa. Edite e ative quando desejar.',
  });
});

// Quick activate / deactivate toggle
router.patch('/questions/:id/status', (req: AuthRequest, res: Response) => {
  const active = Boolean(req.body?.active);
  const result = db
    .prepare("UPDATE questions SET active = ?, updated_at = datetime('now') WHERE id = ?")
    .run(active ? 1 : 0, req.params.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Pergunta não encontrada.' });
    return;
  }
  res.json({ active, message: active ? 'Pergunta ativada.' : 'Pergunta desativada.' });
});

router.delete('/questions/:id', (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const used = db
    .prepare('SELECT COUNT(*) as c FROM test_session_questions WHERE question_id = ?')
    .get(id) as { c: number };

  if (used.c > 0) {
    db.prepare("UPDATE questions SET active = 0, updated_at = datetime('now') WHERE id = ?").run(id);
    res.json({ message: 'Pergunta desativada (preservada por existir em testes históricos).' });
    return;
  }

  const result = db.prepare('DELETE FROM questions WHERE id = ?').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Pergunta não encontrada.' });
    return;
  }
  res.json({ message: 'Pergunta removida.' });
});

// === USERS MANAGEMENT ===
router.get('/users', (_req: AuthRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.age, u.cpf, u.phone, u.role, u.active, u.created_at,
              (SELECT COUNT(*) FROM test_sessions ts WHERE ts.user_id = u.id) as tests_count,
              (SELECT COUNT(*) FROM payments p WHERE p.user_id = u.id AND p.status = 'paid') as paid_count,
              (SELECT COALESCE(SUM(p.amount_cents), 0) FROM payments p WHERE p.user_id = u.id AND p.status = 'paid') as total_paid_cents
       FROM users u
       ORDER BY u.created_at DESC`
    )
    .all() as Array<any>;

  const users = rows.map((u) => ({
    ...u,
    total_paid: Number(((u.total_paid_cents || 0) / 100).toFixed(2)),
  }));

  res.json({ users });
});

router.patch('/users/:id', (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const schema = z.object({
    role: z.enum(['user', 'admin']).optional(),
    active: z.boolean().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }

  if (id === req.user!.id && parsed.data.active === false) {
    res.status(400).json({ error: 'Você não pode desativar sua própria conta de administrador.' });
    return;
  }

  if (parsed.data.role !== undefined) {
    db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(
      parsed.data.role,
      id
    );
  }
  if (parsed.data.active !== undefined) {
    db.prepare("UPDATE users SET active = ?, updated_at = datetime('now') WHERE id = ?").run(
      parsed.data.active ? 1 : 0,
      id
    );
  }

  res.json({ message: 'Usuário atualizado.' });
});

// Change password for a regular (non-admin) user
router.put('/users/:id/password', async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const schema = z.object({
    newPassword: z
      .string()
      .min(6, 'A nova senha deve ter pelo menos 6 caracteres.')
      .max(100, 'A nova senha deve ter no máximo 100 caracteres.'),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Nova senha inválida.' });
    return;
  }

  const target = db
    .prepare('SELECT id, name, email, role FROM users WHERE id = ?')
    .get(id) as { id: string; name: string; email: string; role: 'user' | 'admin' } | undefined;

  if (!target) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  if (target.role !== 'user') {
    res.status(403).json({
      error: 'Por segurança, esta opção permite alterar apenas a senha de usuários comuns.',
    });
    return;
  }

  const hash = await bcrypt.hash(parsed.data.newPassword, 12);
  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
    hash,
    target.id
  );

  res.json({ message: `Senha de ${target.name} atualizada com sucesso.` });
});

// Delete user along with their sessions, results, cached PDFs, email logs, and payment records
router.delete('/users/:id', (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);

  if (id === req.user!.id) {
    res.status(400).json({ error: 'Você não pode excluir sua própria conta de administrador.' });
    return;
  }

  const target = db
    .prepare('SELECT id, name, email FROM users WHERE id = ?')
    .get(id) as { id: string; name: string; email: string } | undefined;

  if (!target) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  const userResults = db
    .prepare(
      `SELECT r.id
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE ts.user_id = ?`
    )
    .all(id) as Array<{ id: string }>;

  const tx = db.transaction(() => {
    db.prepare(
      `DELETE FROM payments
       WHERE user_id = ?
          OR result_id IN (
            SELECT r.id FROM results r
            JOIN test_sessions ts ON ts.id = r.session_id
            WHERE ts.user_id = ?
          )`
    ).run(id, id);

    db.prepare('DELETE FROM email_logs WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM test_sessions WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
  });
  tx();

  for (const r of userResults) {
    deleteCachedReportPdf(r.id);
  }

  res.json({
    deleted: true,
    message: `Usuário ${target.name} e seus dados (testes e pagamentos) foram excluídos.`,
  });
});

// === RESULTS MANAGEMENT ===
router.get('/results', (_req: AuthRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT r.id, r.session_id, r.total_questions, r.correct_answers, r.incorrect_answers,
              r.unanswered_questions, r.accuracy, r.cognitive_score, r.total_time_seconds,
              r.report_json, r.scoring_version, r.is_unlocked, r.created_at,
              ts.user_id, u.name as user_name, u.email as user_email,
              (SELECT p.status FROM payments p WHERE p.result_id = r.id ORDER BY CASE WHEN p.status = 'paid' THEN 0 ELSE 1 END, p.created_at DESC LIMIT 1) as payment_status
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       LEFT JOIN users u ON u.id = ts.user_id
       ORDER BY r.created_at DESC
       LIMIT 200`
    )
    .all() as Array<any>;

  const results = rows.map((r) => {
    const rep = JSON.parse(r.report_json);
    const accuracyVal = rep.accuracy !== undefined ? rep.accuracy : r.accuracy;
    const scoreVal = rep.weightedScore !== undefined ? rep.weightedScore : r.cognitive_score;
    return {
      id: r.id,
      session_id: r.session_id,
      user_id: r.user_id,
      total_questions: r.total_questions,
      correct_count: r.correct_answers,
      incorrect_count: r.incorrect_answers,
      unanswered_count: r.unanswered_questions,
      accuracy: accuracyVal,
      accuracy_formatted: rep.accuracyFormatted || formatPercentPtBr(accuracyVal),
      score: scoreVal,
      score_formatted: rep.weightedScoreFormatted || formatScorePtBr(scoreVal),
      scoring_version: rep.algorithmVersion || r.scoring_version,
      attempt_quality_label: rep.attemptQuality?.label || null,
      previous_versions_count: Array.isArray(rep.previousVersions) ? rep.previousVersions.length : 0,
      level_label:
        rep.performanceClassification?.label ||
        rep.classification?.label ||
        rep.levelLabel ||
        'Desempenho',
      duration_seconds: r.total_time_seconds,
      is_unlocked: r.is_unlocked,
      payment_status: r.payment_status || 'gratuito',
      created_at: r.created_at,
      user_name: r.user_name,
      user_email: r.user_email,
    };
  });

  res.json({ results });
});

// Single result full details for admin modal inspection
router.get('/results/:id', (req: AuthRequest, res: Response) => {
  const row = db
    .prepare(
      `SELECT r.*, ts.user_id, u.name as user_name, u.email as user_email
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       LEFT JOIN users u ON u.id = ts.user_id
       WHERE r.id = ?`
    )
    .get(req.params.id) as any;

  if (!row) {
    res.status(404).json({ error: 'Resultado não encontrado.' });
    return;
  }

  const payment = db
    .prepare(
      'SELECT id, status, amount_cents, billing_type, assas_payment_id, paid_at, created_at FROM payments WHERE result_id = ? ORDER BY created_at DESC LIMIT 1'
    )
    .get(row.id) as any;

  res.json({
    result: {
      id: row.id,
      sessionId: row.session_id,
      createdAt: row.created_at,
      scoringVersion: row.scoring_version,
      userName: row.user_name || 'Visitante',
      userEmail: row.user_email || '',
      isUnlocked: Boolean(row.is_unlocked),
      report: JSON.parse(row.report_json),
      payment: payment
        ? {
            ...payment,
            amount: payment.amount_cents / 100,
          }
        : null,
    },
  });
});

// Explicit administrative recalculation preserving historical report version & original frozen snapshots
router.post('/results/:id/recalculate', (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const adminUser = req.user!;

  const row = db
    .prepare(
      `SELECT r.*, ts.total_time_seconds as session_total_time_seconds
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE r.id = ?`
    )
    .get(id) as any;

  if (!row) {
    res.status(404).json({ error: 'Resultado não encontrado.' });
    return;
  }

  const sessionQRows = db
    .prepare(
      `SELECT question_id, question_snapshot_json
       FROM test_session_questions
       WHERE session_id = ?
       ORDER BY display_order ASC`
    )
    .all(row.session_id) as Array<{ question_id: string; question_snapshot_json: string }>;

  if (sessionQRows.length === 0) {
    res.status(400).json({
      error: 'Não há snapshot original de perguntas registrado para recalcular esta sessão.',
    });
    return;
  }

  const savedAnswers = db
    .prepare(
      'SELECT question_id, selected_option_id, is_correct, response_time_seconds FROM answers WHERE session_id = ?'
    )
    .all(row.session_id) as Array<{
    question_id: string;
    selected_option_id: string | null;
    is_correct: number;
    response_time_seconds: number | null;
  }>;

  const answerMap = new Map(savedAnswers.map((a) => [a.question_id, a]));

  const evalItems: EvaluatedQuestionItem[] = sessionQRows.map((qRow) => {
    const snap = JSON.parse(qRow.question_snapshot_json) as FrozenQuestionSnapshot;
    const a = answerMap.get(snap.id);
    const answered = Boolean(a && a.selected_option_id);
    const isCorrect = answered
      ? snap.correctOptionId !== null && snap.correctOptionId !== undefined
        ? a!.selected_option_id === snap.correctOptionId
        : a!.is_correct === 1
      : false;
    return {
      questionId: snap.id,
      category: snap.category,
      difficulty: snap.difficulty,
      weight: snap.weight,
      answered,
      isCorrect,
      responseTimeSeconds: a ? a.response_time_seconds : null,
    };
  });

  const totalSessionSeconds =
    row.session_total_time_seconds ?? row.total_time_seconds ?? null;

  const previousReport = JSON.parse(row.report_json);
  const existingHistory: HistoricalReportVersion[] = Array.isArray(previousReport.previousVersions)
    ? previousReport.previousVersions
    : [];

  // Preserve previous version snapshot without recursively nesting previousVersions
  const { previousVersions: _omitPrev, ...cleanPreviousSnapshot } = previousReport;
  const archivedEntry: HistoricalReportVersion = {
    algorithmVersion: previousReport.algorithmVersion || row.scoring_version || 'unknown',
    archivedAt: new Date().toISOString(),
    recalculatedBy: adminUser.email,
    accuracy: previousReport.accuracy ?? row.accuracy ?? null,
    weightedScore: previousReport.weightedScore ?? row.cognitive_score ?? null,
    classificationLabel:
      previousReport.performanceClassification?.label ||
      previousReport.classification?.label ||
      'Desempenho',
    reportSnapshot: cleanPreviousSnapshot,
  };

  const recalculated = generateCognitiveReport({
    items: evalItems,
    totalSessionSeconds,
  });

  recalculated.report.previousVersions = [...existingHistory, archivedEntry];

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE results
       SET total_questions = ?,
           correct_answers = ?,
           incorrect_answers = ?,
           unanswered_questions = ?,
           accuracy = ?,
           cognitive_score = ?,
           category_scores_json = ?,
           difficulty_scores_json = ?,
           report_json = ?,
           scoring_version = ?
       WHERE id = ?`
    ).run(
      recalculated.totalQuestions,
      recalculated.correctAnswers,
      recalculated.incorrectAnswers,
      recalculated.unansweredQuestions,
      recalculated.accuracy ?? 0,
      recalculated.weightedScore ?? 0,
      JSON.stringify(recalculated.categoryScores),
      JSON.stringify(recalculated.difficultyScores),
      JSON.stringify(recalculated.report),
      recalculated.scoringVersion,
      id
    );
  });
  tx();

  // Invalidate cached PDF so the next download uses the recalculated version
  deleteCachedReportPdf(id);

  res.json({
    message: `Resultado recalculado com o algoritmo v${recalculated.scoringVersion}. A versão anterior (${archivedEntry.algorithmVersion}) foi preservada.`,
    scoringVersion: recalculated.scoringVersion,
    previousVersion: archivedEntry.algorithmVersion,
    previousVersionsCount: recalculated.report.previousVersions.length,
    report: recalculated.report,
  });
});

router.patch('/results/:id', (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const isUnlocked = Boolean(req.body?.isUnlocked);

  const row = db
    .prepare(
      `SELECT r.id, ts.user_id FROM results r JOIN test_sessions ts ON ts.id = r.session_id WHERE r.id = ?`
    )
    .get(id) as { id: string; user_id: string | null } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Resultado não encontrado.' });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare('UPDATE results SET is_unlocked = ? WHERE id = ?').run(isUnlocked ? 1 : 0, id);
    if (isUnlocked) {
      const existingPaid = db
        .prepare("SELECT id FROM payments WHERE result_id = ? AND status = 'paid' LIMIT 1")
        .get(id);
      if (!existingPaid) {
        db.prepare(
          `INSERT INTO payments (
            id, user_id, result_id, asaas_session_id, assas_payment_id,
            amount_cents, currency, status, billing_type, paid_at, is_demo
          ) VALUES (?, ?, ?, 'admin_release', ?, 0, 'BRL', 'paid', 'ADMIN', datetime('now'), 1)`
        ).run(crypto.randomUUID(), row.user_id, id, `admin_rel_${id.slice(0, 8)}`);
      }
    } else {
      db.prepare(
        "UPDATE payments SET status = 'cancelled', updated_at = datetime('now') WHERE result_id = ? AND billing_type = 'ADMIN'"
      ).run(id);
    }
  });
  tx();

  res.json({ message: 'Status do relatório atualizado.' });
});

// === PAYMENTS MANAGEMENT ===
router.get('/payments', (_req: AuthRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT p.*, u.name as user_name
       FROM payments p
       LEFT JOIN users u ON u.id = p.user_id
       ORDER BY p.created_at DESC
       LIMIT 200`
    )
    .all() as Array<any>;

  const payments = rows.map((p) => ({
    ...p,
    amount: p.amount_cents / 100,
    asaas_payment_id: p.assas_payment_id,
  }));

  res.json({ payments });
});

router.patch('/payments/:id', async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const action = String(req.body?.action || '');

  const payment = db
    .prepare('SELECT id, result_id, assas_payment_id, is_demo FROM payments WHERE id = ?')
    .get(id) as
    | { id: string; result_id: string; assas_payment_id: string; is_demo: number }
    | undefined;

  if (!payment) {
    res.status(404).json({ error: 'Pagamento não encontrado.' });
    return;
  }

  if (action === 'mark_paid') {
    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE payments SET status = 'paid', paid_at = COALESCE(paid_at, datetime('now')), updated_at = datetime('now') WHERE id = ?`
      ).run(id);
      db.prepare('UPDATE results SET is_unlocked = 1 WHERE id = ?').run(payment.result_id);
    });
    tx();
    res.json({ message: 'Pagamento confirmado e relatório liberado.' });
    return;
  }

  if (action === 'refund') {
    const tx = db.transaction(() => {
      db.prepare("UPDATE payments SET status = 'refunded', updated_at = datetime('now') WHERE id = ?").run(
        id
      );
      db.prepare('UPDATE results SET is_unlocked = 0 WHERE id = ?').run(payment.result_id);
    });
    tx();
    res.json({ message: 'Pagamento marcado como estornado e relatório bloqueado.' });
    return;
  }

  if (action === 'sync_asaas') {
    const cfg = getAsaasConfig();
    if (!cfg.isConfigured || payment.is_demo) {
      res.status(400).json({ error: 'Sincronização disponível apenas para cobranças reais do Asaas.' });
      return;
    }
    try {
      const remote = await getAsaasPayment(payment.assas_payment_id);
      const mapped = mapAsaasStatusToLocal(remote.status);
      db.prepare("UPDATE payments SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
        mapped,
        id
      );
      if (mapped === 'paid') {
        db.prepare('UPDATE results SET is_unlocked = 1 WHERE id = ?').run(payment.result_id);
      }
      res.json({ message: `Status sincronizado com o Asaas: ${mapped}.`, status: mapped });
      return;
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Erro ao sincronizar com o Asaas.' });
      return;
    }
  }

  res.status(400).json({ error: 'Ação inválida.' });
});

// Delete a payment record (and re-lock result if no other paid payment remains)
router.delete('/payments/:id', (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const payment = db
    .prepare('SELECT id, result_id FROM payments WHERE id = ?')
    .get(id) as { id: string; result_id: string } | undefined;

  if (!payment) {
    res.status(404).json({ error: 'Pagamento não encontrado.' });
    return;
  }

  let shouldRelock = false;
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM payments WHERE id = ?').run(id);
    const otherPaid = db
      .prepare("SELECT id FROM payments WHERE result_id = ? AND status = 'paid' LIMIT 1")
      .get(payment.result_id);
    if (!otherPaid) {
      shouldRelock = true;
      db.prepare('UPDATE results SET is_unlocked = 0 WHERE id = ?').run(payment.result_id);
    }
  });
  tx();

  if (shouldRelock) {
    deleteCachedReportPdf(payment.result_id);
  }

  res.json({ deleted: true, message: 'Registro de pagamento excluído com sucesso.' });
});

// === SETTINGS MANAGEMENT ===
const DEFAULT_CATEGORY_DIST: Record<(typeof CATEGORIES)[number], number> = {
  visual_matrix: 12,
  visual_sequence: 8,
  spatial_reasoning: 8,
  numerical_reasoning: 6,
  logical_reasoning: 6,
};

const CATEGORY_LABELS_PT: Record<(typeof CATEGORIES)[number], string> = {
  visual_matrix: 'Matrizes visuais',
  visual_sequence: 'Sequências visuais',
  spatial_reasoning: 'Raciocínio espacial',
  numerical_reasoning: 'Raciocínio numérico',
  logical_reasoning: 'Raciocínio lógico',
};

function getActiveQuestionCountsByCategory(): Record<string, number> {
  const rows = db
    .prepare('SELECT category, COUNT(*) as c FROM questions WHERE active = 1 GROUP BY category')
    .all() as Array<{ category: string; c: number }>;
  const map: Record<string, number> = {
    visual_matrix: 0,
    visual_sequence: 0,
    spatial_reasoning: 0,
    numerical_reasoning: 0,
    logical_reasoning: 0,
  };
  for (const r of rows) {
    map[r.category] = r.c;
  }
  return map;
}

router.post('/settings/logo', (req: AuthRequest, res: Response) => {
  upload.single('logo')(req, res, (multerErr: any) => {
    if (multerErr) {
      res.status(400).json({ error: multerErr.message || 'Erro ao enviar logo.' });
      return;
    }
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'Nenhum arquivo de imagem enviado.' });
      return;
    }
    try {
      const saved = validateAndSaveUploadedImage(req.file.buffer, 'branding');
      setSetting('site_logo', saved.url);
      res.status(201).json(saved);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Logo inválido.' });
    }
  });
});

router.get('/settings', (_req: AuthRequest, res: Response) => {
  const all = getAllSettings();
  const hasApiKey = Boolean((all.asaas_api_key || '').trim());
  let categoryDistribution = { ...DEFAULT_CATEGORY_DIST };
  if (all.category_distribution_json) {
    try {
      categoryDistribution = { ...DEFAULT_CATEGORY_DIST, ...JSON.parse(all.category_distribution_json) };
    } catch {
      // use default
    }
  }
  const activeCounts = getActiveQuestionCountsByCategory();
  const totalActiveQuestions = Object.values(activeCounts).reduce((a, b) => a + b, 0);

  res.json({
    settings: {
      site_name: all.site_name || 'IQ Test',
      site_logo: all.site_logo || '',
      support_email: all.support_email || 'suporte@cogniva.com.br',
      report_price: all.report_price || '29.90',
      report_original_price: all.report_original_price || '59.90',
      test_duration_minutes: all.test_duration_minutes || '25',
      questions_per_test: all.questions_per_test || '40',
      category_distribution: categoryDistribution,
      active_question_counts: activeCounts,
      total_active_questions: totalActiveQuestions,
      asaas_env: all.asaas_env || 'sandbox',
      asaas_webhook_token: all.asaas_webhook_token || '',
      asaas_api_key_configured: hasApiKey,
      asaas_api_key_masked: hasApiKey
        ? `${all.asaas_api_key.slice(0, 6)}••••••${all.asaas_api_key.slice(-4)}`
        : '',
    },
  });
});

router.put('/settings', (req: AuthRequest, res: Response) => {
  const distSchema = z.object({
    visual_matrix: z.coerce.number().int().min(0).max(100),
    visual_sequence: z.coerce.number().int().min(0).max(100),
    spatial_reasoning: z.coerce.number().int().min(0).max(100),
    numerical_reasoning: z.coerce.number().int().min(0).max(100),
    logical_reasoning: z.coerce.number().int().min(0).max(100),
  });

  const schema = z.object({
    site_name: z.string().trim().min(2).max(80).optional(),
    site_logo: z.string().trim().max(300).optional(),
    support_email: z.string().trim().email('E-mail de contato inválido.').optional(),
    report_price: z
      .string()
      .refine((v) => !Number.isNaN(parseFloat(v)) && parseFloat(v) >= 1, 'Valor inválido')
      .optional(),
    report_original_price: z
      .string()
      .refine((v) => !Number.isNaN(parseFloat(v)) && parseFloat(v) >= 1, 'Valor inválido')
      .optional(),
    test_duration_minutes: z
      .string()
      .refine((v) => parseInt(v, 10) >= 5 && parseInt(v, 10) <= 120, 'Duração deve ser entre 5 e 120 minutos.')
      .optional(),
    questions_per_test: z
      .string()
      .refine((v) => parseInt(v, 10) >= 5 && parseInt(v, 10) <= 100, 'Quantidade de perguntas deve ser entre 5 e 100.')
      .optional(),
    category_distribution: distSchema.optional(),
    asaas_env: z.enum(['sandbox', 'production']).optional(),
    asaas_api_key: z.string().optional(),
    asaas_webhook_token: z.string().trim().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Configurações inválidas.' });
    return;
  }

  const data = parsed.data;
  const activeCounts = getActiveQuestionCountsByCategory();
  const totalActive = Object.values(activeCounts).reduce((a, b) => a + b, 0);

  // Validate active question availability before allowing test configuration changes!
  const targetQuestions =
    data.questions_per_test !== undefined
      ? parseInt(data.questions_per_test, 10)
      : parseInt(getAllSettings().questions_per_test || '40', 10);

  if (data.questions_per_test !== undefined || data.category_distribution !== undefined) {
    if (targetQuestions > totalActive) {
      res.status(400).json({
        error: `Perguntas ativas insuficientes: existem apenas ${totalActive} perguntas ativas no banco, mas você solicitou ${targetQuestions}.`,
      });
      return;
    }

    if (data.category_distribution) {
      const distSum = Object.values(data.category_distribution).reduce((a, b) => a + b, 0);
      if (distSum !== targetQuestions) {
        res.status(400).json({
          error: `A soma da distribuição das categorias (${distSum}) deve ser igual à quantidade de perguntas do teste (${targetQuestions}).`,
        });
        return;
      }

      for (const cat of CATEGORIES) {
        const needed = data.category_distribution[cat];
        const available = activeCounts[cat] || 0;
        if (needed > available) {
          res.status(400).json({
            error: `A categoria "${CATEGORY_LABELS_PT[cat]}" possui apenas ${available} pergunta(s) ativa(s), mas você configurou ${needed}.`,
          });
          return;
        }
      }
    }
  }

  const keys = [
    'site_name',
    'site_logo',
    'support_email',
    'report_price',
    'report_original_price',
    'test_duration_minutes',
    'questions_per_test',
    'asaas_env',
    'asaas_webhook_token',
  ] as const;

  for (const k of keys) {
    if (data[k] !== undefined) {
      setSetting(k, String(data[k]));
    }
  }

  if (data.category_distribution !== undefined) {
    setSetting('category_distribution_json', JSON.stringify(data.category_distribution));
  }

  if (data.asaas_api_key !== undefined) {
    if (data.asaas_api_key === '__CLEAR__') {
      setSetting('asaas_api_key', '');
    } else if (data.asaas_api_key.trim().length > 0) {
      setSetting('asaas_api_key', data.asaas_api_key.trim());
    }
  }

  res.json({ message: 'Configurações salvas com sucesso.' });
});

export default router;
