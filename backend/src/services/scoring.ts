import { logError } from './logger';
import { CategoryKey, CategoryScoreItem } from './categoryAnalysis';
import { DifficultyLevelScore } from './difficultyAnalysis';
import { formatPercentPtBr, formatScorePtBr, INSUFFICIENT_DATA_LABEL } from './formatters';
import {
  getCategoryStrengthClassification,
  getPerformanceClassification,
} from './performanceClassification';
import { buildCategoryAnalysisText, CATEGORY_LABELS, CATEGORY_RECOMMENDATION_BANK } from './reportTemplates';

export const SCORING_VERSION = '4.0.0';

export const DIFFICULTY_WEIGHTS: Record<number, number> = {
  1: 1.0,
  2: 1.25,
  3: 1.5,
  4: 1.75,
  5: 2.0,
};

export const CATEGORY_ORDER: CategoryKey[] = [
  'visual_matrix',
  'visual_sequence',
  'spatial_reasoning',
  'numerical_reasoning',
  'logical_reasoning',
];

export const VALID_CATEGORY_SET = new Set<string>(CATEGORY_ORDER);

export interface EvaluatedQuestionItem {
  questionId: string;
  category: CategoryKey;
  difficulty: number; // 1..5
  weight?: number; // Optional snapshot weight override to preserve historical weights
  answered: boolean;
  isCorrect: boolean;
  responseTimeSeconds?: number | null;
}

export class ScoringDataInconsistencyError extends Error {
  public readonly details: string[];

  constructor(message: string, details: string[] = []) {
    super(message);
    this.name = 'ScoringDataInconsistencyError';
    this.details = details;
  }
}

export interface ConsolidatedTotalsCheck {
  totalQuestions: number;
  answeredQuestions?: number;
  correctAnswers?: number;
  incorrectAnswers?: number;
  unansweredQuestions?: number;
  categoryTotals?: Partial<Record<CategoryKey, { total: number; correct: number }>>;
}

/**
 * Validates external/consolidated summary data consistency before generating reports.
 * Logs and throws ScoringDataInconsistencyError if totals disagree with category breakdown
 * or contain invalid negative / impossible values.
 */
export function validateConsolidatedData(data: ConsolidatedTotalsCheck): void {
  const issues: string[] = [];

  if (!Number.isInteger(data.totalQuestions) || data.totalQuestions < 0) {
    issues.push(`totalQuestions inválido: ${data.totalQuestions}`);
  }

  if (
    data.correctAnswers !== undefined &&
    data.incorrectAnswers !== undefined &&
    data.unansweredQuestions !== undefined
  ) {
    if (data.correctAnswers < 0 || data.incorrectAnswers < 0 || data.unansweredQuestions < 0) {
      issues.push('Contagens de acertos, erros ou não respondidas não podem ser negativas.');
    }
    const sum = data.correctAnswers + data.incorrectAnswers + data.unansweredQuestions;
    if (sum !== data.totalQuestions) {
      issues.push(
        `Soma de acertos (${data.correctAnswers}) + erros (${data.incorrectAnswers}) + não respondidas (${data.unansweredQuestions}) = ${sum}, diferente de totalQuestions (${data.totalQuestions}).`
      );
    }
    if (
      data.answeredQuestions !== undefined &&
      data.answeredQuestions !== data.correctAnswers + data.incorrectAnswers
    ) {
      issues.push(
        `answeredQuestions (${data.answeredQuestions}) diverge de acertos + erros (${
          data.correctAnswers + data.incorrectAnswers
        }).`
      );
    }
  }

  if (data.categoryTotals) {
    let catTotalSum = 0;
    let catCorrectSum = 0;
    for (const [cat, stats] of Object.entries(data.categoryTotals)) {
      if (!stats) continue;
      if (!VALID_CATEGORY_SET.has(cat)) {
        issues.push(`Categoria desconhecida: ${cat}`);
        continue;
      }
      if (stats.total < 0 || stats.correct < 0 || stats.correct > stats.total) {
        issues.push(
          `Valores inválidos na categoria ${cat}: acertos=${stats.correct}, total=${stats.total}`
        );
      }
      catTotalSum += stats.total;
      catCorrectSum += stats.correct;
    }

    if (catTotalSum !== data.totalQuestions) {
      issues.push(
        `Soma das perguntas por categoria (${catTotalSum}) diverge do total geral (${data.totalQuestions}).`
      );
    }
    if (data.correctAnswers !== undefined && catCorrectSum !== data.correctAnswers) {
      issues.push(
        `Soma dos acertos por categoria (${catCorrectSum}) diverge do total de acertos (${data.correctAnswers}).`
      );
    }
  }

  if (issues.length > 0) {
    const err = new ScoringDataInconsistencyError(
      'Inconsistência detectada nos dados da avaliação.',
      issues
    );
    logError('scoring.validateConsolidatedData', err, { issues });
    throw err;
  }
}

export function getDifficultyWeight(difficulty: number, explicitWeight?: number): number {
  if (
    typeof explicitWeight === 'number' &&
    Number.isFinite(explicitWeight) &&
    explicitWeight > 0
  ) {
    return explicitWeight;
  }
  const rounded = Math.round(difficulty);
  if (rounded >= 1 && rounded <= 5 && DIFFICULTY_WEIGHTS[rounded] !== undefined) {
    return DIFFICULTY_WEIGHTS[rounded];
  }
  return 1.0;
}

export interface CoreScoringCalculation {
  totalQuestions: number;
  answeredQuestions: number;
  correctAnswers: number;
  incorrectAnswers: number;
  unansweredQuestions: number;
  accuracy: number | null;
  accuracyFormatted: string;
  answeredAccuracy: number | null;
  answeredAccuracyFormatted: string;
  errorRate: number | null;
  errorRateFormatted: string;
  completionRate: number | null;
  completionRateFormatted: string;
  weightedScore: number | null;
  weightedScoreFormatted: string;
  earnedWeight: number;
  totalWeight: number;
  categoryScores: CategoryScoreItem[];
  difficultyScores: DifficultyLevelScore[];
  answeredResponseTimes: Array<number | null | undefined>;
  duplicateAnswersRemoved: number;
}

/**
 * Pure core mathematical engine with NO intermediate rounding.
 * - Deduplicates repeated questionId entries (keeps last occurrence deterministically).
 * - Rejects invalid categories, invalid difficulty levels, or logically inconsistent items (e.g. unanswered yet marked correct).
 * - Guarantees no NaN, no Infinity, no negative percentages, and no percentages > 100%.
 * - Returns null (not invented 0) whenever a denominator is 0.
 */
export function computeCoreScoring(items: EvaluatedQuestionItem[]): CoreScoringCalculation {
  if (!Array.isArray(items)) {
    const err = new ScoringDataInconsistencyError('Lista de itens avaliados inválida.');
    logError('scoring.computeCoreScoring', err);
    throw err;
  }

  // Deduplicate by questionId (preserving original position order, updating with latest answer)
  const dedupMap = new Map<string, EvaluatedQuestionItem>();
  let duplicateAnswersRemoved = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item.questionId !== 'string' || !item.questionId.trim()) {
      const err = new ScoringDataInconsistencyError(
        `Item na posição ${i} sem questionId válido.`
      );
      logError('scoring.computeCoreScoring', err, { index: i });
      throw err;
    }

    if (!VALID_CATEGORY_SET.has(item.category)) {
      const err = new ScoringDataInconsistencyError(
        `Categoria inválida "${item.category}" na questão ${item.questionId}.`
      );
      logError('scoring.computeCoreScoring', err, { questionId: item.questionId, category: item.category });
      throw err;
    }

    if (
      typeof item.difficulty !== 'number' ||
      !Number.isFinite(item.difficulty) ||
      item.difficulty < 1 ||
      item.difficulty > 5
    ) {
      const err = new ScoringDataInconsistencyError(
        `Dificuldade inválida (${item.difficulty}) na questão ${item.questionId}.`
      );
      logError('scoring.computeCoreScoring', err, { questionId: item.questionId, difficulty: item.difficulty });
      throw err;
    }

    if (dedupMap.has(item.questionId)) {
      duplicateAnswersRemoved += 1;
    }
    dedupMap.set(item.questionId, item);
  }

  const normalizedItems = Array.from(dedupMap.values());
  const totalQuestions = normalizedItems.length;

  let correctAnswers = 0;
  let incorrectAnswers = 0;
  let unansweredQuestions = 0;
  let totalWeight = 0;
  let earnedWeight = 0;
  const answeredResponseTimes: Array<number | null | undefined> = [];

  const catBuckets: Record<
    CategoryKey,
    { total: number; answered: number; correct: number; incorrect: number; unanswered: number }
  > = {
    visual_matrix: { total: 0, answered: 0, correct: 0, incorrect: 0, unanswered: 0 },
    visual_sequence: { total: 0, answered: 0, correct: 0, incorrect: 0, unanswered: 0 },
    spatial_reasoning: { total: 0, answered: 0, correct: 0, incorrect: 0, unanswered: 0 },
    numerical_reasoning: { total: 0, answered: 0, correct: 0, incorrect: 0, unanswered: 0 },
    logical_reasoning: { total: 0, answered: 0, correct: 0, incorrect: 0, unanswered: 0 },
  };

  const diffBuckets: Record<
    number,
    { total: number; answered: number; correct: number; incorrect: number; unanswered: number; weight: number }
  > = {
    1: { total: 0, answered: 0, correct: 0, incorrect: 0, unanswered: 0, weight: DIFFICULTY_WEIGHTS[1] },
    2: { total: 0, answered: 0, correct: 0, incorrect: 0, unanswered: 0, weight: DIFFICULTY_WEIGHTS[2] },
    3: { total: 0, answered: 0, correct: 0, incorrect: 0, unanswered: 0, weight: DIFFICULTY_WEIGHTS[3] },
    4: { total: 0, answered: 0, correct: 0, incorrect: 0, unanswered: 0, weight: DIFFICULTY_WEIGHTS[4] },
    5: { total: 0, answered: 0, correct: 0, incorrect: 0, unanswered: 0, weight: DIFFICULTY_WEIGHTS[5] },
  };

  for (const item of normalizedItems) {
    const diffLevel = Math.round(item.difficulty);
    const weight = getDifficultyWeight(diffLevel, item.weight);
    totalWeight += weight;

    const catBucket = catBuckets[item.category];
    const diffBucket = diffBuckets[diffLevel];

    catBucket.total += 1;
    diffBucket.total += 1;

    if (!item.answered) {
      // Unanswered questions NEVER generate points even if isCorrect was accidentally true
      unansweredQuestions += 1;
      catBucket.unanswered += 1;
      diffBucket.unanswered += 1;
    } else {
      catBucket.answered += 1;
      diffBucket.answered += 1;
      answeredResponseTimes.push(item.responseTimeSeconds);

      if (item.isCorrect) {
        correctAnswers += 1;
        earnedWeight += weight;
        catBucket.correct += 1;
        diffBucket.correct += 1;
      } else {
        incorrectAnswers += 1;
        catBucket.incorrect += 1;
        diffBucket.incorrect += 1;
      }
    }
  }

  const answeredQuestions = correctAnswers + incorrectAnswers;

  // Internal invariant verification
  if (
    answeredQuestions + unansweredQuestions !== totalQuestions ||
    correctAnswers + incorrectAnswers + unansweredQuestions !== totalQuestions
  ) {
    const err = new ScoringDataInconsistencyError(
      'Violação de invariante interno nos totais calculados.'
    );
    logError('scoring.computeCoreScoring', err);
    throw err;
  }

  const clampPct = (val: number): number => Math.max(0, Math.min(100, val));

  // Unrounded full-precision metrics (null when denominator === 0; multiply before dividing to avoid IEEE-754 drift like 11/40*100)
  const accuracy =
    totalQuestions > 0 ? clampPct((correctAnswers * 100) / totalQuestions) : null;
  const answeredAccuracy =
    answeredQuestions > 0 ? clampPct((correctAnswers * 100) / answeredQuestions) : null;
  const errorRate =
    totalQuestions > 0 ? clampPct((incorrectAnswers * 100) / totalQuestions) : null;
  const completionRate =
    totalQuestions > 0 ? clampPct((answeredQuestions * 100) / totalQuestions) : null;
  const weightedScore =
    totalWeight > 0 ? clampPct((earnedWeight * 100) / totalWeight) : null;

  // Category scores (unrounded percentage; null when total === 0)
  const categoryScores: CategoryScoreItem[] = CATEGORY_ORDER.map((cat) => {
    const stat = catBuckets[cat];
    const pct = stat.total > 0 ? clampPct((stat.correct * 100) / stat.total) : null;
    const classification = getPerformanceClassification(pct, 'category_accuracy');
    const strengthClassification = getCategoryStrengthClassification(pct);
    const label = CATEGORY_LABELS[cat];

    return {
      category: cat,
      label,
      total: stat.total,
      answered: stat.answered,
      correct: stat.correct,
      incorrect: stat.incorrect,
      unanswered: stat.unanswered,
      percentage: pct,
      percentageFormatted: formatPercentPtBr(pct),
      classification,
      strengthClassification,
      bandKey: classification.key,
      bandLabel: classification.label,
      analysis: buildCategoryAnalysisText({
        category: cat,
        label,
        total: stat.total,
        correct: stat.correct,
        percentage: pct,
        bandKey: classification.key,
      }),
      recommendation: CATEGORY_RECOMMENDATION_BANK[cat].summary,
    };
  });

  // Difficulty scores (unrounded percentage; null when total === 0)
  const difficultyScores: DifficultyLevelScore[] = [1, 2, 3, 4, 5].map((level) => {
    const stat = diffBuckets[level];
    const pct = stat.total > 0 ? clampPct((stat.correct * 100) / stat.total) : null;
    return {
      difficulty: level,
      weight: stat.weight,
      total: stat.total,
      answered: stat.answered,
      correct: stat.correct,
      incorrect: stat.incorrect,
      unanswered: stat.unanswered,
      percentage: pct,
      percentageFormatted: formatPercentPtBr(pct),
    };
  });

  return {
    totalQuestions,
    answeredQuestions,
    correctAnswers,
    incorrectAnswers,
    unansweredQuestions,
    accuracy,
    accuracyFormatted: accuracy !== null ? formatPercentPtBr(accuracy) : INSUFFICIENT_DATA_LABEL,
    answeredAccuracy,
    answeredAccuracyFormatted:
      answeredAccuracy !== null ? formatPercentPtBr(answeredAccuracy) : INSUFFICIENT_DATA_LABEL,
    errorRate,
    errorRateFormatted: errorRate !== null ? formatPercentPtBr(errorRate) : INSUFFICIENT_DATA_LABEL,
    completionRate,
    completionRateFormatted:
      completionRate !== null ? formatPercentPtBr(completionRate) : INSUFFICIENT_DATA_LABEL,
    weightedScore,
    weightedScoreFormatted:
      weightedScore !== null ? formatScorePtBr(weightedScore) : INSUFFICIENT_DATA_LABEL,
    earnedWeight,
    totalWeight,
    categoryScores,
    difficultyScores,
    answeredResponseTimes,
    duplicateAnswersRemoved,
  };
}
