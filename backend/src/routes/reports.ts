import { Router, Response } from 'express';
import fs from 'fs';
import { db, getSetting } from '../db/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import {
  CategoryScoreItem,
  CognitiveReport,
  DifficultyLevelScore,
} from '../services/reportGenerator';
import { formatPercentPtBr, formatScorePtBr } from '../services/formatters';
import { getOrGenerateReportPdf } from '../services/pdfReport';
import type { FrozenQuestionSnapshot } from './test';

const router = Router();

interface ResultJoinRow {
  id: string;
  session_id: string;
  user_id: string | null;
  total_questions: number;
  correct_answers: number;
  incorrect_answers: number;
  unanswered_questions: number;
  accuracy: number;
  cognitive_score: number;
  total_time_seconds: number;
  category_scores_json: string;
  difficulty_scores_json: string;
  report_json: string;
  scoring_version: string;
  is_unlocked: number;
  created_at: string;
}

function findConfirmedPayment(resultId: string) {
  return db
    .prepare("SELECT id, paid_at FROM payments WHERE result_id = ? AND status = 'paid' LIMIT 1")
    .get(resultId) as { id: string; paid_at: string | null } | undefined;
}

function findLatestPayment(resultId: string) {
  return db
    .prepare(
      'SELECT id, status, amount_cents, paid_at, created_at FROM payments WHERE result_id = ? ORDER BY created_at DESC LIMIT 1'
    )
    .get(resultId) as
    | { id: string; status: string; amount_cents: number; paid_at: string | null }
    | undefined;
}

router.get('/my', authenticate, (req: AuthRequest, res: Response) => {
  const user = req.user!;
  const rows = db
    .prepare(
      `SELECT r.*, ts.user_id
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE ts.user_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(user.id) as ResultJoinRow[];

  const attempts = rows.map((row) => {
    const confirmedPayment = findConfirmedPayment(row.id);
    const latestPayment = findLatestPayment(row.id);

    const isPremium = Boolean(confirmedPayment) && Boolean(row.is_unlocked);
    const categories = JSON.parse(row.category_scores_json) as CategoryScoreItem[];
    const report = JSON.parse(row.report_json) as CognitiveReport;
    const levelLabel =
      report.performanceClassification?.label || report.classification?.label || 'Desempenho';
    const accuracyVal = report.accuracy !== undefined ? report.accuracy : row.accuracy;
    const weightedVal =
      report.weightedScore !== undefined ? report.weightedScore : row.cognitive_score;

    return {
      id: row.id,
      sessionId: row.session_id,
      createdAt: row.created_at,
      scoringVersion: report.algorithmVersion || row.scoring_version,
      totalQuestions: row.total_questions,
      correctCount: row.correct_answers,
      accuracy: accuracyVal,
      accuracyFormatted: report.accuracyFormatted || formatPercentPtBr(accuracyVal),
      durationSeconds: row.total_time_seconds,
      levelLabel,
      attemptQualityLabel: report.attemptQuality?.label || null,
      reportStatus: isPremium ? ('premium' as const) : ('gratuito' as const),
      paymentStatus: confirmedPayment ? 'paid' : latestPayment?.status || 'none',
      paidAt: confirmedPayment?.paid_at || null,
      isUnlocked: isPremium,
      cognitiveScore: isPremium ? weightedVal : null,
      cognitiveScoreFormatted: isPremium ? formatScorePtBr(weightedVal) : null,
      categoryScores: isPremium ? categories : null,
    };
  });

  const premiumAttempts = attempts.filter((a) => a.isUnlocked);
  const latestPremium = premiumAttempts[0] || null;
  const bestScore = premiumAttempts.reduce(
    (max, r) => Math.max(max, r.cognitiveScore ?? 0),
    0
  );

  res.json({
    userName: user.name,
    stats: {
      totalTests: attempts.length,
      unlockedReports: premiumAttempts.length,
      bestScore: premiumAttempts.length > 0 ? bestScore : null,
      latestLevel: attempts[0]?.levelLabel || null,
    },
    latestTest: attempts[0] || null,
    latestCategoryScores: latestPremium?.categoryScores || null,
    attempts,
  });
});

// Paid Advanced Report (validates owner + confirmed payment)
router.get('/:id', authenticate, (req: AuthRequest, res: Response) => {
  const user = req.user!;
  const { id } = req.params;

  const row = db
    .prepare(
      `SELECT r.*, ts.user_id
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE r.id = ?`
    )
    .get(id) as ResultJoinRow | undefined;

  if (!row) {
    res.status(404).json({ error: 'Relatório não encontrado.' });
    return;
  }

  if (row.user_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'Você não tem permissão para acessar este relatório.' });
    return;
  }

  const confirmedPayment = findConfirmedPayment(row.id);
  const hasPaidAccess = Boolean(confirmedPayment) && Boolean(row.is_unlocked);

  if (!hasPaidAccess && user.role !== 'admin') {
    res.status(402).json({
      error: 'Este relatório é gratuito. Conclua o pagamento para acessar o relatório completo.',
      requiresCheckout: true,
    });
    return;
  }

  const categoryScores = JSON.parse(row.category_scores_json) as CategoryScoreItem[];
  const difficultyScores = JSON.parse(row.difficulty_scores_json) as DifficultyLevelScore[];
  const report = JSON.parse(row.report_json) as CognitiveReport;

  const owner = row.user_id
    ? (db.prepare('SELECT name, email FROM users WHERE id = ?').get(row.user_id) as
        | { name: string; email: string }
        | undefined)
    : undefined;

  const reviewRows = db
    .prepare(
      `SELECT tsq.display_order, tsq.question_snapshot_json,
              COALESCE(a.is_correct, 0) as is_correct,
              a.selected_option_id, a.response_time_seconds
       FROM test_session_questions tsq
       LEFT JOIN answers a ON a.session_id = tsq.session_id AND a.question_id = tsq.question_id
       WHERE tsq.session_id = ?
       ORDER BY tsq.display_order ASC`
    )
    .all(row.session_id) as Array<{
    display_order: number;
    question_snapshot_json: string;
    is_correct: number;
    selected_option_id: string | null;
    response_time_seconds: number | null;
  }>;

  const reviewItems = reviewRows.map((item) => {
    const snap = JSON.parse(item.question_snapshot_json) as FrozenQuestionSnapshot;
    return {
      index: item.display_order,
      category: snap.category,
      difficulty: snap.difficulty,
      questionText: snap.questionText,
      answered: Boolean(item.selected_option_id),
      isCorrect: item.is_correct === 1,
      responseTimeSeconds: item.response_time_seconds || 0,
      explanation: snap.explanation || '',
    };
  });

  res.json({
    id: row.id,
    sessionId: row.session_id,
    createdAt: row.created_at,
    participantName: owner?.name || user.name,
    participantEmail: owner?.email || user.email,
    scoringVersion: row.scoring_version,
    isUnlocked: hasPaidAccess,
    report,
    categoryScores,
    difficultyScores,
    reviewItems,
  });
});

// Authenticated PDF Download: validates owner + confirmed payment, generates on demand into private backend/storage/reports and reuses cached file!
router.get('/:id/pdf', authenticate, async (req: AuthRequest, res: Response) => {
  const user = req.user!;
  const { id } = req.params;

  const row = db
    .prepare(
      `SELECT r.*, ts.user_id
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE r.id = ?`
    )
    .get(id) as ResultJoinRow | undefined;

  if (!row) {
    res.status(404).json({ error: 'Relatório não encontrado.' });
    return;
  }

  if (row.user_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'Acesso não autorizado a este relatório.' });
    return;
  }

  // Strictly validate confirmed payment for this specific result
  const confirmedPayment = findConfirmedPayment(row.id);
  const hasPaidAccess = Boolean(confirmedPayment) && Boolean(row.is_unlocked);

  if (!hasPaidAccess && user.role !== 'admin') {
    res.status(402).json({
      error: 'Download de PDF disponível apenas para relatórios com pagamento confirmado.',
    });
    return;
  }

  const owner = row.user_id
    ? (db.prepare('SELECT name, email FROM users WHERE id = ?').get(row.user_id) as
        | { name: string; email: string }
        | undefined)
    : undefined;

  const report = JSON.parse(row.report_json) as CognitiveReport;
  const siteName = getSetting('site_name', 'IQ Test');

  try {
    const { filePath, cacheHit } = await getOrGenerateReportPdf({
      reportId: row.id,
      userName: owner?.name || user.name,
      userEmail: owner?.email || user.email,
      completedAt: row.created_at,
      siteName,
      report,
    });

    const safeFilename = `relatorio-iq-test-${row.id.slice(0, 8)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Report-Cache', cacheHit ? 'HIT' : 'MISS');

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Erro ao ler o arquivo PDF gerado.' });
      }
    });
    stream.pipe(res);
  } catch (err) {
    console.error('[PDF Report] Erro ao gerar PDF:', err);
    res.status(500).json({ error: 'Não foi possível gerar o relatório em PDF.' });
  }
});

export default router;
