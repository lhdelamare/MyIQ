import { Router, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { db, getSetting } from '../db/database';
import {
  authenticate,
  AuthRequest,
  canAccessSession,
  clearAnonCookie,
  generateSecureToken,
  getAnonTokenFromRequest,
  hashAnonymousToken,
  optionalAuth,
  setAnonCookie,
  timingSafeHashEquals,
} from '../middleware/auth';
import {
  CategoryKey,
  EvaluatedQuestionItem,
  generateCognitiveReport,
} from '../services/reportGenerator';
import { getDifficultyWeight } from '../services/scoring';
import {
  formatDurationPtBr,
  formatPercentPtBr,
  formatScorePtBr,
} from '../services/formatters';
import { triggerImmediateEmailsForResult } from '../services/emailService';

const router = Router();

interface QuestionOptionRow {
  id: string;
  question_id: string;
  option_text: string;
  option_image: string | null;
  display_order: number;
}

export interface FrozenQuestionSnapshot {
  id: string;
  category: CategoryKey;
  difficulty: number;
  weight?: number;                // Frozen difficulty weight at session creation
  questionType: 'text_text' | 'visual_text' | 'visual_visual';
  questionText: string;
  questionImage: string | null;
  correctOptionId: string | null; // Server-only: NEVER sent to client!
  explanation: string;            // Server-only: NEVER sent to client!
  options: Array<{
    id: string;
    optionText: string;
    optionImage: string | null;
    displayOrder: number;
  }>;
}

// Target distribution across the 5 categories (12/8/8/6/6 for 40 questions)
const CATEGORY_PROPORTIONS: Array<{ category: CategoryKey; share: number }> = [
  { category: 'visual_matrix', share: 0.3 },
  { category: 'visual_sequence', share: 0.2 },
  { category: 'spatial_reasoning', share: 0.2 },
  { category: 'numerical_reasoning', share: 0.15 },
  { category: 'logical_reasoning', share: 0.15 },
];

function shuffleCrypto<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function toPublicQuestion(snap: FrozenQuestionSnapshot) {
  return {
    id: snap.id,
    category: snap.category,
    difficulty: snap.difficulty,
    questionType: snap.questionType,
    questionText: snap.questionText,
    questionImage: snap.questionImage,
    options: snap.options,
  };
}

const saveAnswerSchema = z.object({
  questionId: z.string().min(1),
  selectedOptionId: z.string().min(1).nullable(),
  responseTimeSeconds: z.number().int().min(0).max(3600).default(0),
});

const completeSessionSchema = z.object({
  answers: z
    .record(
      z.string(),
      z.object({
        selectedOptionId: z.string().min(1).nullable(),
        responseTimeSeconds: z.number().int().min(0).max(3600).default(0),
      })
    )
    .optional(),
});

function loadSessionPayload(session: {
  id: string;
  started_at: string;
  expires_at: string;
}) {
  const qRows = db
    .prepare(
      `SELECT question_snapshot_json
       FROM test_session_questions
       WHERE session_id = ?
       ORDER BY display_order ASC`
    )
    .all(session.id) as Array<{ question_snapshot_json: string }>;

  const questions = qRows.map((r) =>
    toPublicQuestion(JSON.parse(r.question_snapshot_json) as FrozenQuestionSnapshot)
  );

  const ansRows = db
    .prepare(
      `SELECT question_id, selected_option_id, response_time_seconds
       FROM answers
       WHERE session_id = ?`
    )
    .all(session.id) as Array<{
    question_id: string;
    selected_option_id: string | null;
    response_time_seconds: number;
  }>;

  const savedAnswers: Record<
    string,
    { selectedOptionId: string | null; responseTimeSeconds: number }
  > = {};
  for (const a of ansRows) {
    savedAnswers[a.question_id] = {
      selectedOptionId: a.selected_option_id,
      responseTimeSeconds: a.response_time_seconds,
    };
  }

  const nowMs = Date.now();
  const expiresMs = new Date(session.expires_at).getTime();
  const startedMs = new Date(session.started_at).getTime();
  const remainingSeconds = Math.max(0, Math.floor((expiresMs - nowMs) / 1000));
  const durationMinutes = Math.max(1, Math.round((expiresMs - startedMs) / 60000));

  return {
    sessionId: session.id,
    startedAt: session.started_at,
    expiresAt: session.expires_at,
    serverNow: new Date(nowMs).toISOString(),
    remainingSeconds,
    durationMinutes,
    totalQuestions: questions.length,
    questions,
    savedAnswers,
  };
}

function finalizeSessionInDb(
  session: { id: string; started_at: string; expires_at: string },
  extraAnswers?: Record<
    string,
    { selectedOptionId: string | null; responseTimeSeconds: number }
  >
): {
  resultId: string;
  levelLabel: string;
  totalQuestions: number;
  totalTimeSeconds: number;
} {
  const existingResult = db
    .prepare(
      'SELECT id, total_questions, total_time_seconds, report_json FROM results WHERE session_id = ?'
    )
    .get(session.id) as
    | { id: string; total_questions: number; total_time_seconds: number; report_json: string }
    | undefined;

  if (existingResult) {
    const rep = JSON.parse(existingResult.report_json);
    return {
      resultId: existingResult.id,
      levelLabel: rep.classification?.label || rep.levelLabel || 'Desempenho',
      totalQuestions: existingResult.total_questions,
      totalTimeSeconds: existingResult.total_time_seconds,
    };
  }

  const sessionQRows = db
    .prepare(
      `SELECT question_id, question_snapshot_json
       FROM test_session_questions
       WHERE session_id = ?
       ORDER BY display_order ASC`
    )
    .all(session.id) as Array<{ question_id: string; question_snapshot_json: string }>;

  const snapshots = sessionQRows.map(
    (r) => JSON.parse(r.question_snapshot_json) as FrozenQuestionSnapshot
  );
  const snapshotMap = new Map(snapshots.map((s) => [s.id, s]));

  const upsertAnswerStmt = db.prepare(
    `INSERT INTO answers (id, session_id, question_id, selected_option_id, is_correct, response_time_seconds, answered_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(session_id, question_id) DO UPDATE SET
       selected_option_id = excluded.selected_option_id,
       is_correct = excluded.is_correct,
       response_time_seconds = MAX(answers.response_time_seconds, excluded.response_time_seconds),
       answered_at = datetime('now')`
  );

  // Compute totalTimeSeconds strictly from backend timestamps (capped at expires_at)
  const startedMs = new Date(session.started_at).getTime();
  const expiresMs = new Date(session.expires_at).getTime();
  const effectiveEndMs = Math.min(Date.now(), expiresMs);
  const totalTimeSeconds = Number.isNaN(startedMs)
    ? 0
    : Math.max(1, Math.round((effectiveEndMs - startedMs) / 1000));

  const resultId = crypto.randomUUID();

  const tx = db.transaction(() => {
    // Re-check inside transaction for strict concurrency idempotency
    const insideExisting = db
      .prepare('SELECT id, total_questions, total_time_seconds, report_json FROM results WHERE session_id = ?')
      .get(session.id) as
      | { id: string; total_questions: number; total_time_seconds: number; report_json: string }
      | undefined;
    if (insideExisting) {
      const rep = JSON.parse(insideExisting.report_json);
      return {
        resultId: insideExisting.id,
        levelLabel: rep.classification?.label || rep.levelLabel || 'Desempenho',
        totalQuestions: insideExisting.total_questions,
        totalTimeSeconds: insideExisting.total_time_seconds,
      };
    }

    if (extraAnswers) {
      for (const [qId, ans] of Object.entries(extraAnswers)) {
        const snap = snapshotMap.get(qId);
        if (!snap) continue;
        if (ans.selectedOptionId && !snap.options.some((o) => o.id === ans.selectedOptionId)) {
          continue;
        }
        const isCorrect =
          ans.selectedOptionId && snap.correctOptionId === ans.selectedOptionId ? 1 : 0;
        upsertAnswerStmt.run(
          crypto.randomUUID(),
          session.id,
          qId,
          ans.selectedOptionId,
          isCorrect,
          ans.responseTimeSeconds || 0
        );
      }
    }

    const savedAnswers = db
      .prepare('SELECT question_id, selected_option_id, is_correct, response_time_seconds FROM answers WHERE session_id = ?')
      .all(session.id) as Array<{
      question_id: string;
      selected_option_id: string | null;
      is_correct: number;
      response_time_seconds: number;
    }>;

    const answerMap = new Map(savedAnswers.map((a) => [a.question_id, a]));

    const evalItems: EvaluatedQuestionItem[] = snapshots.map((snap) => {
      const a = answerMap.get(snap.id);
      return {
        questionId: snap.id,
        category: snap.category,
        difficulty: snap.difficulty,
        weight: snap.weight,
        answered: Boolean(a && a.selected_option_id),
        isCorrect: Boolean(a && a.is_correct === 1),
        responseTimeSeconds: a ? a.response_time_seconds : null,
      };
    });

    const scoring = generateCognitiveReport({
      items: evalItems,
      totalSessionSeconds: totalTimeSeconds,
    });

    db.prepare(
      `UPDATE test_sessions
       SET status = 'completed', completed_at = datetime('now'), total_time_seconds = ?
       WHERE id = ?`
    ).run(totalTimeSeconds, session.id);

    db.prepare(
      `INSERT INTO results (
        id, session_id, total_questions, correct_answers, incorrect_answers,
        unanswered_questions, accuracy, cognitive_score, total_time_seconds,
        category_scores_json, difficulty_scores_json, report_json, scoring_version, is_unlocked
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    ).run(
      resultId,
      session.id,
      scoring.totalQuestions,
      scoring.correctAnswers,
      scoring.incorrectAnswers,
      scoring.unansweredQuestions,
      scoring.accuracy ?? 0,
      scoring.weightedScore ?? 0,
      totalTimeSeconds,
      JSON.stringify(scoring.categoryScores),
      JSON.stringify(scoring.difficultyScores),
      JSON.stringify(scoring.report),
      scoring.scoringVersion
    );

    return {
      resultId,
      levelLabel: scoring.classification.label,
      totalQuestions: scoring.totalQuestions,
      totalTimeSeconds,
    };
  });

  const finalized = tx();

  // Trigger immediate post-test emails asynchronously (only sends if session already has a user_id & SMTP enabled)
  void triggerImmediateEmailsForResult(finalized.resultId, 'test_completed');

  return finalized;
}

function findActiveInProgressSession(req: AuthRequest) {
  if (req.user) {
    return db
      .prepare(
        `SELECT id, user_id, anonymous_token_hash, status, started_at, expires_at
         FROM test_sessions
         WHERE user_id = ? AND status = 'in_progress'
         ORDER BY started_at DESC
         LIMIT 1`
      )
      .get(req.user.id) as
      | {
          id: string;
          user_id: string | null;
          anonymous_token_hash: string | null;
          status: string;
          started_at: string;
          expires_at: string;
        }
      | undefined;
  }

  const rawAnon = getAnonTokenFromRequest(req);
  if (!rawAnon) return undefined;
  const hash = hashAnonymousToken(rawAnon);

  return db
    .prepare(
      `SELECT id, user_id, anonymous_token_hash, status, started_at, expires_at
       FROM test_sessions
       WHERE user_id IS NULL AND anonymous_token_hash = ? AND status = 'in_progress'
       ORDER BY started_at DESC
       LIMIT 1`
    )
    .get(hash) as
    | {
        id: string;
        user_id: string | null;
        anonymous_token_hash: string | null;
        status: string;
        started_at: string;
        expires_at: string;
      }
    | undefined;
}

// Recover active in-progress session on page reload (with server-authoritative countdown & auto-finalize on expiry)
router.get('/sessions/active', optionalAuth, (req: AuthRequest, res: Response) => {
  const activeSession = findActiveInProgressSession(req);
  if (!activeSession) {
    res.json({ active: false });
    return;
  }

  const expiresMs = new Date(activeSession.expires_at).getTime();
  if (Date.now() >= expiresMs) {
    const finalized = finalizeSessionInDb(activeSession);
    res.json({
      active: false,
      expiredCompleted: true,
      resultId: finalized.resultId,
      sessionId: activeSession.id,
      requiresAuth: !req.user,
    });
    return;
  }

  const payload = loadSessionPayload(activeSession);
  res.json({ active: true, ...payload });
});

// Start a new test session (or resume existing non-expired session unless forceNew=true)
router.post('/sessions', optionalAuth, (req: AuthRequest, res: Response) => {
  const forceNew = Boolean(req.body?.forceNew);

  if (!forceNew) {
    const existing = findActiveInProgressSession(req);
    if (existing) {
      const expiresMs = new Date(existing.expires_at).getTime();
      if (Date.now() < expiresMs) {
        const resumed = loadSessionPayload(existing);
        res.json({ resumed: true, ...resumed });
        return;
      } else {
        // Auto-finalize expired session before starting a new one
        finalizeSessionInDb(existing);
      }
    }
  }

  const limit = parseInt(getSetting('questions_per_test', '40'), 10) || 40;
  const durationMinutes = parseInt(getSetting('test_duration_minutes', '25'), 10) || 25;

  const allActive = db
    .prepare(
      `SELECT id, category, difficulty, question_type, question_text, question_image, correct_option_id, explanation
       FROM questions
       WHERE active = 1
       ORDER BY difficulty ASC, id ASC`
    )
    .all() as Array<{
    id: string;
    category: CategoryKey;
    difficulty: number;
    question_type: 'text_text' | 'visual_text' | 'visual_visual';
    question_text: string;
    question_image: string | null;
    correct_option_id: string | null;
    explanation: string;
  }>;

  if (allActive.length === 0) {
    res.status(400).json({ error: 'Nenhuma questão ativa encontrada para iniciar o teste.' });
    return;
  }

  // Group active questions by category (preserving difficulty order inside each category)
  const byCategory = new Map<CategoryKey, typeof allActive>();
  for (const { category } of CATEGORY_PROPORTIONS) {
    byCategory.set(category, []);
  }
  for (const q of allActive) {
    const list = byCategory.get(q.category) || [];
    list.push(q);
    byCategory.set(q.category, list);
  }

  // Pick respecting admin-configured category_distribution_json (or default 30/20/20/15/15 proportions)
  let customDist: Record<string, number> | null = null;
  const distRaw = getSetting('category_distribution_json', '');
  if (distRaw) {
    try {
      customDist = JSON.parse(distRaw);
    } catch {
      customDist = null;
    }
  }

  const selected: typeof allActive = [];
  const selectedIds = new Set<string>();

  for (const { category, share } of CATEGORY_PROPORTIONS) {
    const targetCount =
      customDist && typeof customDist[category] === 'number'
        ? customDist[category]
        : Math.round(limit * share);
    const pool = byCategory.get(category) || [];
    const take = pool.slice(0, targetCount);
    for (const q of take) {
      if (selected.length < limit && !selectedIds.has(q.id)) {
        selected.push(q);
        selectedIds.add(q.id);
      }
    }
  }

  // Fill any remaining slots if a category had fewer than target active questions
  if (selected.length < limit) {
    for (const q of allActive) {
      if (selected.length >= limit) break;
      if (!selectedIds.has(q.id)) {
        selected.push(q);
        selectedIds.add(q.id);
      }
    }
  }

  // Sort final questions in progressive difficulty (1 -> 5), interleaving categories smoothly at each level
  const catOrder: CategoryKey[] = [
    'visual_matrix',
    'visual_sequence',
    'spatial_reasoning',
    'numerical_reasoning',
    'logical_reasoning',
  ];
  selected.sort(
    (a, b) =>
      a.difficulty - b.difficulty ||
      catOrder.indexOf(a.category) - catOrder.indexOf(b.category) ||
      a.id.localeCompare(b.id)
  );

  const getOptionsStmt = db.prepare(
    `SELECT id, question_id, option_text, option_image, display_order
     FROM question_options
     WHERE question_id = ?
     ORDER BY display_order ASC`
  );

  const sessionId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000).toISOString();

  let anonymousTokenHash: string | null = null;
  let anonTokenToSet: string | null = null;

  if (!req.user) {
    const existingRaw = getAnonTokenFromRequest(req);
    const rawToken = existingRaw || generateSecureToken();
    anonymousTokenHash = hashAnonymousToken(rawToken);
    if (!existingRaw) {
      anonTokenToSet = rawToken;
    }
  }

  // Snapshot questions with RANDOMIZED option positions (server keeps correctOptionId secret)
  const frozenSnapshots: FrozenQuestionSnapshot[] = selected.map((q) => {
    const opts = getOptionsStmt.all(q.id) as QuestionOptionRow[];
    const shuffled = shuffleCrypto(opts);
    return {
      id: q.id,
      category: q.category,
      difficulty: q.difficulty,
      weight: getDifficultyWeight(q.difficulty),
      questionType: q.question_type,
      questionText: q.question_text,
      questionImage: q.question_image,
      correctOptionId: q.correct_option_id,
      explanation: q.explanation,
      options: shuffled.map((o, idx) => ({
        id: o.id,
        optionText: o.option_text,
        optionImage: o.option_image,
        displayOrder: idx,
      })),
    };
  });

  const insertSession = db.prepare(
    `INSERT INTO test_sessions (id, user_id, anonymous_token_hash, status, started_at, expires_at)
     VALUES (?, ?, ?, 'in_progress', ?, ?)`
  );
  const insertSessionQuestion = db.prepare(
    `INSERT INTO test_session_questions (id, session_id, question_id, display_order, question_snapshot_json)
     VALUES (?, ?, ?, ?, ?)`
  );

  const tx = db.transaction(() => {
    insertSession.run(
      sessionId,
      req.user ? req.user.id : null,
      anonymousTokenHash,
      now.toISOString(),
      expiresAt
    );
    frozenSnapshots.forEach((snap, idx) => {
      insertSessionQuestion.run(
        crypto.randomUUID(),
        sessionId,
        snap.id,
        idx + 1,
        JSON.stringify(snap)
      );
    });
  });
  tx();

  if (anonTokenToSet) {
    setAnonCookie(res, anonTokenToSet);
  }

  res.status(201).json({
    resumed: false,
    sessionId,
    startedAt: now.toISOString(),
    expiresAt,
    serverNow: now.toISOString(),
    remainingSeconds: durationMinutes * 60,
    durationMinutes,
    totalQuestions: frozenSnapshots.length,
    questions: frozenSnapshots.map(toPublicQuestion),
    savedAnswers: {},
  });
});

// Auto-save an answer (or skipped time) with backend expiration enforcement — never leaks is_correct!
router.post('/sessions/:sessionId/answers', optionalAuth, (req: AuthRequest, res: Response) => {
  const { sessionId } = req.params;
  const parsed = saveAnswerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados da resposta inválidos.' });
    return;
  }

  const session = db
    .prepare(
      'SELECT id, user_id, anonymous_token_hash, status, started_at, expires_at FROM test_sessions WHERE id = ?'
    )
    .get(sessionId) as
    | {
        id: string;
        user_id: string | null;
        anonymous_token_hash: string | null;
        status: string;
        started_at: string;
        expires_at: string;
      }
    | undefined;

  if (!session) {
    res.status(404).json({ error: 'Sessão de teste não encontrada.' });
    return;
  }

  if (!canAccessSession(session, req)) {
    res.status(403).json({ error: 'Você não tem permissão para acessar esta sessão de teste.' });
    return;
  }

  if (session.status !== 'in_progress') {
    const existingRes = db
      .prepare('SELECT id FROM results WHERE session_id = ?')
      .get(sessionId) as { id: string } | undefined;
    res.status(409).json({
      error: 'Esta sessão de teste já foi encerrada.',
      completed: true,
      resultId: existingRes?.id,
      requiresAuth: !req.user,
    });
    return;
  }

  // Enforce backend session expiration timestamp!
  if (Date.now() >= new Date(session.expires_at).getTime()) {
    const finalized = finalizeSessionInDb(session);
    res.status(409).json({
      error: 'O tempo da avaliação terminou. Suas respostas foram finalizadas automaticamente.',
      expired: true,
      resultId: finalized.resultId,
      requiresAuth: !req.user,
    });
    return;
  }

  const { questionId, selectedOptionId, responseTimeSeconds } = parsed.data;

  const sessionQ = db
    .prepare(
      'SELECT question_snapshot_json FROM test_session_questions WHERE session_id = ? AND question_id = ?'
    )
    .get(sessionId, questionId) as { question_snapshot_json: string } | undefined;

  if (!sessionQ) {
    res.status(400).json({ error: 'Questão não pertence a esta sessão.' });
    return;
  }

  const snap = JSON.parse(sessionQ.question_snapshot_json) as FrozenQuestionSnapshot;
  if (selectedOptionId !== null && !snap.options.some((o) => o.id === selectedOptionId)) {
    res.status(400).json({ error: 'Alternativa inválida para esta questão.' });
    return;
  }

  const isCorrect =
    selectedOptionId !== null && snap.correctOptionId === selectedOptionId ? 1 : 0;

  db.prepare(
    `INSERT INTO answers (id, session_id, question_id, selected_option_id, is_correct, response_time_seconds, answered_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(session_id, question_id) DO UPDATE SET
       selected_option_id = excluded.selected_option_id,
       is_correct = excluded.is_correct,
       response_time_seconds = excluded.response_time_seconds,
       answered_at = datetime('now')`
  ).run(crypto.randomUUID(), sessionId, questionId, selectedOptionId, isCorrect, responseTimeSeconds);

  const remainingSeconds = Math.max(
    0,
    Math.floor((new Date(session.expires_at).getTime() - Date.now()) / 1000)
  );

  res.json({ saved: true, remainingSeconds });
});

// Complete session (manual or auto-submit on timeout)
router.post('/sessions/:sessionId/complete', optionalAuth, (req: AuthRequest, res: Response) => {
  const { sessionId } = req.params;
  const parsed = completeSessionSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Formato inválido ao finalizar o teste.' });
    return;
  }

  const session = db
    .prepare(
      `SELECT id, user_id, anonymous_token_hash, status, started_at, expires_at
       FROM test_sessions WHERE id = ?`
    )
    .get(sessionId) as
    | {
        id: string;
        user_id: string | null;
        anonymous_token_hash: string | null;
        status: string;
        started_at: string;
        expires_at: string;
      }
    | undefined;

  if (!session) {
    res.status(404).json({ error: 'Sessão de teste não encontrada.' });
    return;
  }

  if (!canAccessSession(session, req)) {
    res.status(403).json({ error: 'Você não tem permissão para finalizar esta sessão.' });
    return;
  }

  const finalized = finalizeSessionInDb(session, parsed.data.answers);

  res.status(201).json({
    resultId: finalized.resultId,
    sessionId,
    requiresAuth: !req.user,
    levelLabel: finalized.levelLabel,
    totalQuestions: finalized.totalQuestions,
    totalTimeSeconds: finalized.totalTimeSeconds,
  });
});

// Basic result endpoint: requires account binding if anonymous, then shows basic result + full report offer!
router.get('/results/:id', optionalAuth, (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const row = db
    .prepare(
      `SELECT r.*, ts.user_id, ts.anonymous_token_hash
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE r.id = ?`
    )
    .get(id) as any;

  if (!row) {
    res.status(404).json({ error: 'Resultado não encontrado.' });
    return;
  }

  if (!canAccessSession({ user_id: row.user_id, anonymous_token_hash: row.anonymous_token_hash }, req)) {
    res.status(403).json({ error: 'Você não tem permissão para visualizar este resultado.' });
    return;
  }

  // Post-test step 1: If the user completed anonymously and hasn't registered/logged in yet,
  // prompt account creation/login to bind the session before showing the basic result!
  if (!req.user && !row.user_id) {
    res.json({
      id: row.id,
      sessionId: row.session_id,
      requiresAuth: true,
      totalQuestions: row.total_questions,
      answeredQuestions: row.total_questions - row.unanswered_questions,
      durationSeconds: row.total_time_seconds,
      createdAt: row.created_at,
    });
    return;
  }

  const report = JSON.parse(row.report_json);
  const isUnlocked = Boolean(row.is_unlocked);
  const price = parseFloat(getSetting('report_price', '29.90'));
  const originalPrice = parseFloat(getSetting('report_original_price', '59.90'));

  const classification = report.performanceClassification ||
    report.classification || {
      key: 'intermediate',
      label: report.levelLabel || 'Desempenho intermediário',
      rangeLabel: '',
      internalNote:
        'Classificação interna da plataforma neste teste (não representa classificação científica de inteligência).',
      metricSource: 'weighted_score',
      metricDescription: 'Baseada na pontuação ponderada geral (escala interna de 0 a 100).',
    };

  const accuracyValue =
    report.accuracy !== undefined ? report.accuracy : row.accuracy;
  const weightedScoreValue =
    report.weightedScore !== undefined ? report.weightedScore : row.cognitive_score;

  res.json({
    id: row.id,
    sessionId: row.session_id,
    requiresAuth: false,
    createdAt: row.created_at,
    scoringVersion: report.algorithmVersion || row.scoring_version,
    totalQuestions: row.total_questions,
    answeredQuestions: row.total_questions - row.unanswered_questions,
    // Free basic result metrics (formatted identically across basic, full report, and PDF)
    correctCount: row.correct_answers,
    incorrectCount: row.incorrect_answers,
    unansweredCount: row.unanswered_questions,
    accuracy: accuracyValue,
    accuracyFormatted: report.accuracyFormatted || formatPercentPtBr(accuracyValue),
    answeredAccuracy: report.answeredAccuracy ?? null,
    answeredAccuracyFormatted:
      report.answeredAccuracyFormatted || formatPercentPtBr(report.answeredAccuracy ?? null),
    completionRate: report.completionRate ?? null,
    completionRateFormatted:
      report.completionRateFormatted || formatPercentPtBr(report.completionRate ?? null),
    durationSeconds: row.total_time_seconds,
    durationFormatted: formatDurationPtBr(row.total_time_seconds),
    classification,
    levelLabel: classification.label,
    basicSummary: report.summary?.basic || report.basicSummary || report.generalSummary || '',
    attemptQuality: report.attemptQuality
      ? {
          level: report.attemptQuality.level,
          label: report.attemptQuality.label,
          totalPoints: report.attemptQuality.totalPoints,
          hasRelevantAlerts: report.attemptQuality.hasRelevantAlerts,
        }
      : null,
    disclaimer:
      report.disclaimer ||
      'Nota metodológica: Esta avaliação possui caráter exclusivamente informativo e recreativo.',
    methodologicalLimitations: report.methodologicalLimitations || [],
    // Offer & lock status
    isUnlocked,
    hasOwner: Boolean(row.user_id),
    isOwner: Boolean(req.user && (req.user.id === row.user_id || req.user.role === 'admin')),
    reportPrice: price,
    reportOriginalPrice: originalPrice,
    // Weighted cognitive score revealed only in the paid advanced report
    cognitiveScore: isUnlocked ? weightedScoreValue : null,
    cognitiveScoreFormatted: isUnlocked ? formatScorePtBr(weightedScoreValue) : null,
  });
});

// Explicit claim endpoint validating anonymous token hash
router.post('/sessions/:sessionId/claim', authenticate, (req: AuthRequest, res: Response) => {
  const { sessionId } = req.params;
  const user = req.user!;

  const session = db
    .prepare('SELECT id, user_id, anonymous_token_hash FROM test_sessions WHERE id = ?')
    .get(sessionId) as
    | { id: string; user_id: string | null; anonymous_token_hash: string | null }
    | undefined;

  if (!session) {
    res.status(404).json({ error: 'Sessão não encontrada.' });
    return;
  }

  if (session.user_id === user.id) {
    res.json({ claimed: true });
    return;
  }

  if (session.user_id && session.user_id !== user.id) {
    res.status(403).json({ error: 'Esta sessão já pertence a outra conta.' });
    return;
  }

  const rawToken = getAnonTokenFromRequest(req);
  if (
    !rawToken ||
    !session.anonymous_token_hash ||
    !timingSafeHashEquals(hashAnonymousToken(rawToken), session.anonymous_token_hash)
  ) {
    res.status(403).json({ error: 'Não foi possível validar a posse da sessão anônima.' });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare(
      'UPDATE test_sessions SET user_id = ?, anonymous_token_hash = NULL WHERE id = ? AND user_id IS NULL'
    ).run(user.id, sessionId);
    db.prepare(
      `UPDATE payments SET user_id = ?, updated_at = datetime('now')
       WHERE user_id IS NULL AND result_id IN (SELECT id FROM results WHERE session_id = ?)`
    ).run(user.id, sessionId);
  });
  tx();

  clearAnonCookie(res);

  // Trigger immediate post-test emails now that the anonymous session is bound to a real user email
  const claimedResult = db
    .prepare('SELECT id FROM results WHERE session_id = ? LIMIT 1')
    .get(sessionId) as { id: string } | undefined;
  if (claimedResult) {
    void triggerImmediateEmailsForResult(claimedResult.id, 'test_completed');
  }

  res.json({ claimed: true });
});

export default router;
