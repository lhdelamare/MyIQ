import {
  AttemptQualityConfig,
  AttemptQualityResult,
  evaluateAttemptQuality,
} from './attemptQuality';
import {
  analyzeCategoryStrengths,
  CategoryKey,
  CategoryScoreItem,
  CategoryStrengthsAnalysis,
} from './categoryAnalysis';
import {
  analyzeDifficultyPerformance,
  DifficultyAnalysisResult,
  DifficultyLevelScore,
} from './difficultyAnalysis';
import {
  getPerformanceClassification,
  PerformanceClassification,
} from './performanceClassification';
import {
  buildCombinedSummaries,
  buildRecommendations,
  METHODOLOGICAL_LIMITATIONS,
  REPORT_DISCLAIMER,
  StructuredRecommendation,
} from './reportTemplates';
import {
  analyzeResponseSpeed,
  ResponseSpeedAnalysis,
  ResponseSpeedThresholds,
  ResponseTimeMetrics,
} from './responseSpeed';
import {
  computeCoreScoring,
  ConsolidatedTotalsCheck,
  EvaluatedQuestionItem,
  SCORING_VERSION,
  validateConsolidatedData,
} from './scoring';

export { SCORING_VERSION } from './scoring';
export type { EvaluatedQuestionItem } from './scoring';
export type { CategoryKey, CategoryScoreItem } from './categoryAnalysis';
export type { DifficultyLevelScore } from './difficultyAnalysis';

export interface HistoricalReportVersion {
  algorithmVersion: string;
  archivedAt: string;
  recalculatedBy?: string;
  accuracy: number | null;
  weightedScore: number | null;
  classificationLabel: string;
  reportSnapshot: Record<string, unknown>;
}

export interface CognitiveReport {
  // Section 11 canonical structure
  algorithmVersion: string;
  summary: {
    basic: string;
    general: string;
  };
  accuracy: number | null;
  accuracyFormatted: string;
  answeredAccuracy: number | null;
  answeredAccuracyFormatted: string;
  errorRate: number | null;
  errorRateFormatted: string;
  weightedScore: number | null;
  weightedScoreFormatted: string;
  performanceClassification: PerformanceClassification;
  completionRate: number | null;
  completionRateFormatted: string;
  responseTime: ResponseTimeMetrics;
  responseSpeedAnalysis: ResponseSpeedAnalysis;
  categoryScores: CategoryScoreItem[];
  difficultyScores: DifficultyLevelScore[];
  difficultyAnalysis: DifficultyAnalysisResult;
  attemptQuality: AttemptQualityResult;
  relativeStrengths: CategoryStrengthsAnalysis['relativeStrengths'];
  observedStrengths: CategoryStrengthsAnalysis['observedStrengths'];
  lowestCategories: CategoryStrengthsAnalysis['lowestCategories'];
  developmentAreas: CategoryStrengthsAnalysis['developmentAreas'];
  recommendations: StructuredRecommendation[];
  conclusion: string;
  methodologicalLimitations: string[];

  // Compatibility fields for existing persisted readers / API consumers
  version: string;
  disclaimer: string;
  classification: PerformanceClassification;
  basicSummary: string;
  generalSummary: string;
  metrics: {
    totalQuestions: number;
    answeredQuestions: number;
    correctAnswers: number;
    incorrectAnswers: number;
    unansweredQuestions: number;
    accuracy: number | null;
    answeredAccuracy: number | null;
    errorRate: number | null;
    cognitiveScore: number | null;
    weightedScore: number | null;
    totalWeight: number;
    earnedWeight: number;
    totalTimeSeconds: number | null;
    averageTimePerQuestionSeconds: number | null;
    medianTimePerQuestionSeconds: number | null;
    completionRate: number | null;
  };
  categoryAnalysis: CategoryScoreItem[];
  timeAnalysis: {
    totalTimeSeconds: number | null;
    averageTimePerQuestionSeconds: number | null;
    medianTimePerQuestionSeconds: number | null;
    completionRate: number | null;
    paceKey: string;
    paceLabel: string;
    isEstimated: boolean;
    sourceLabel: string;
    summary: string;
  };
  areasToPractice: {
    tied: boolean;
    allEqual: boolean;
    percentage: number | null;
    categories: CategoryStrengthsAnalysis['lowestCategories']['categories'];
    summary: string;
  };
  exerciseRecommendations: Array<{
    category?: CategoryKey;
    type: 'attempt_quality' | 'category';
    label: string;
    percentage?: number | null;
    percentageFormatted?: string;
    topics: string[];
    recommendation: string;
  }>;
  dataNotes: {
    duplicateAnswersRemoved: number;
    invalidTimesIgnored: number;
    missingCategories: Array<{ category: CategoryKey; label: string }>;
  };
  previousVersions?: HistoricalReportVersion[];
}

export interface GenerateCognitiveReportInput {
  items: EvaluatedQuestionItem[];
  totalSessionSeconds: number | null | undefined;
  expectedTotals?: ConsolidatedTotalsCheck;
  speedThresholds?: ResponseSpeedThresholds;
  qualityConfig?: AttemptQualityConfig;
}

export interface CognitiveEvaluationOutput {
  totalQuestions: number;
  answeredQuestions: number;
  correctAnswers: number;
  incorrectAnswers: number;
  unansweredQuestions: number;
  accuracy: number | null;
  answeredAccuracy: number | null;
  cognitiveScore: number | null;
  weightedScore: number | null;
  totalTimeSeconds: number | null;
  averageTimePerQuestionSeconds: number | null;
  medianTimePerQuestionSeconds: number | null;
  completionRate: number | null;
  classification: PerformanceClassification;
  highestCategories: CategoryKey[];
  lowestCategories: CategoryKey[];
  categoryScores: CategoryScoreItem[];
  difficultyScores: DifficultyLevelScore[];
  report: CognitiveReport;
  scoringVersion: string;
}

/**
 * Main centralized backend entry point for calculating scores, interpreting performance,
 * evaluating attempt quality, and generating deterministic reports.
 */
export function generateCognitiveReport(
  input: GenerateCognitiveReportInput
): CognitiveEvaluationOutput {
  if (input.expectedTotals) {
    validateConsolidatedData(input.expectedTotals);
  }

  const core = computeCoreScoring(input.items);

  // Validate against expectedTotals if caller passed consolidated totals alongside items
  if (input.expectedTotals) {
    validateConsolidatedData({
      totalQuestions: input.expectedTotals.totalQuestions,
      answeredQuestions: input.expectedTotals.answeredQuestions ?? core.answeredQuestions,
      correctAnswers: input.expectedTotals.correctAnswers ?? core.correctAnswers,
      incorrectAnswers: input.expectedTotals.incorrectAnswers ?? core.incorrectAnswers,
      unansweredQuestions: input.expectedTotals.unansweredQuestions ?? core.unansweredQuestions,
      categoryTotals: input.expectedTotals.categoryTotals,
    });
  }

  // General classification ALWAYS uses weightedScore (0..100)
  const performanceClassification = getPerformanceClassification(
    core.weightedScore,
    'weighted_score'
  );

  // Speed analysis (measured per-question times when available; session estimate otherwise; never alters score)
  const { metrics: responseTime, analysis: responseSpeedAnalysis } = analyzeResponseSpeed({
    answeredResponseTimes: core.answeredResponseTimes,
    answeredQuestionsCount: core.answeredQuestions,
    totalSessionSeconds: input.totalSessionSeconds,
    thresholds: input.speedThresholds,
  });

  // Difficulty group analysis (Basic 1-2, Intermediate 3, Advanced 4-5; requires >= 5 per compared group)
  const difficultyAnalysis = analyzeDifficultyPerformance(core.difficultyScores);

  // Attempt quality heuristics (mutually exclusive rules, never modifies score)
  const attemptQuality = evaluateAttemptQuality({
    completionRate: core.completionRate,
    totalQuestions: core.totalQuestions,
    answeredQuestions: core.answeredQuestions,
    responseTime,
    responseSpeed: responseSpeedAnalysis,
    difficultyAnalysis,
    config: input.qualityConfig,
  });

  // Category strengths & priorities (only >= 75% counts as observed strength)
  const categoryStrengths = analyzeCategoryStrengths(core.categoryScores);

  // Combined multi-indicator deterministic narrative
  const { basicSummary, generalSummary, conclusion } = buildCombinedSummaries({
    totalQuestions: core.totalQuestions,
    answeredQuestions: core.answeredQuestions,
    correctAnswers: core.correctAnswers,
    incorrectAnswers: core.incorrectAnswers,
    unansweredQuestions: core.unansweredQuestions,
    accuracy: core.accuracy,
    answeredAccuracy: core.answeredAccuracy,
    weightedScore: core.weightedScore,
    completionRate: core.completionRate,
    classification: performanceClassification,
    responseSpeed: responseSpeedAnalysis,
    difficultyAnalysis,
    categoryStrengths,
    attemptQuality,
  });

  // Proportional recommendations (prioritizes retaking with care when quality alerts >= 3 pts)
  const recommendations = buildRecommendations({
    attemptQuality,
    categoryStrengths,
    answeredQuestions: core.answeredQuestions,
  });

  const report: CognitiveReport = {
    algorithmVersion: SCORING_VERSION,
    summary: {
      basic: basicSummary,
      general: generalSummary,
    },
    accuracy: core.accuracy,
    accuracyFormatted: core.accuracyFormatted,
    answeredAccuracy: core.answeredAccuracy,
    answeredAccuracyFormatted: core.answeredAccuracyFormatted,
    errorRate: core.errorRate,
    errorRateFormatted: core.errorRateFormatted,
    weightedScore: core.weightedScore,
    weightedScoreFormatted: core.weightedScoreFormatted,
    performanceClassification,
    completionRate: core.completionRate,
    completionRateFormatted: core.completionRateFormatted,
    responseTime,
    responseSpeedAnalysis,
    categoryScores: core.categoryScores,
    difficultyScores: core.difficultyScores,
    difficultyAnalysis,
    attemptQuality,
    relativeStrengths: categoryStrengths.relativeStrengths,
    observedStrengths: categoryStrengths.observedStrengths,
    lowestCategories: categoryStrengths.lowestCategories,
    developmentAreas: categoryStrengths.developmentAreas,
    recommendations,
    conclusion,
    methodologicalLimitations: METHODOLOGICAL_LIMITATIONS,

    // Compatibility fields
    version: SCORING_VERSION,
    disclaimer: REPORT_DISCLAIMER,
    classification: performanceClassification,
    basicSummary,
    generalSummary,
    metrics: {
      totalQuestions: core.totalQuestions,
      answeredQuestions: core.answeredQuestions,
      correctAnswers: core.correctAnswers,
      incorrectAnswers: core.incorrectAnswers,
      unansweredQuestions: core.unansweredQuestions,
      accuracy: core.accuracy,
      answeredAccuracy: core.answeredAccuracy,
      errorRate: core.errorRate,
      cognitiveScore: core.weightedScore,
      weightedScore: core.weightedScore,
      totalWeight: core.totalWeight,
      earnedWeight: core.earnedWeight,
      totalTimeSeconds: responseTime.totalSessionSeconds,
      averageTimePerQuestionSeconds: responseTime.averageSeconds,
      medianTimePerQuestionSeconds: responseTime.medianSeconds,
      completionRate: core.completionRate,
    },
    categoryAnalysis: core.categoryScores,
    timeAnalysis: {
      totalTimeSeconds: responseTime.totalSessionSeconds,
      averageTimePerQuestionSeconds: responseTime.averageSeconds,
      medianTimePerQuestionSeconds: responseTime.medianSeconds,
      completionRate: core.completionRate,
      paceKey: responseSpeedAnalysis.key,
      paceLabel: responseSpeedAnalysis.label,
      isEstimated: responseSpeedAnalysis.isEstimated,
      sourceLabel: responseSpeedAnalysis.sourceLabel,
      summary: responseSpeedAnalysis.interpretation,
    },
    areasToPractice: {
      tied: categoryStrengths.lowestCategories.tied,
      allEqual: categoryStrengths.allEqual,
      percentage: categoryStrengths.lowestCategories.percentage,
      categories: categoryStrengths.lowestCategories.categories,
      summary: categoryStrengths.developmentAreas.summary,
    },
    exerciseRecommendations: recommendations.map((r) => ({
      category: r.category,
      type: r.type,
      label: r.label,
      percentage: r.percentage,
      percentageFormatted: r.percentageFormatted,
      topics: r.topics,
      recommendation: r.recommendation,
    })),
    dataNotes: {
      duplicateAnswersRemoved: core.duplicateAnswersRemoved,
      invalidTimesIgnored: responseTime.invalidTimesIgnoredCount,
      missingCategories: categoryStrengths.missingCategories,
    },
  };

  return {
    totalQuestions: core.totalQuestions,
    answeredQuestions: core.answeredQuestions,
    correctAnswers: core.correctAnswers,
    incorrectAnswers: core.incorrectAnswers,
    unansweredQuestions: core.unansweredQuestions,
    accuracy: core.accuracy,
    answeredAccuracy: core.answeredAccuracy,
    cognitiveScore: core.weightedScore,
    weightedScore: core.weightedScore,
    totalTimeSeconds: responseTime.totalSessionSeconds,
    averageTimePerQuestionSeconds: responseTime.averageSeconds,
    medianTimePerQuestionSeconds: responseTime.medianSeconds,
    completionRate: core.completionRate,
    classification: performanceClassification,
    highestCategories: categoryStrengths.relativeStrengths.categories.map((c) => c.category),
    lowestCategories: categoryStrengths.lowestCategories.categories.map((c) => c.category),
    categoryScores: core.categoryScores,
    difficultyScores: core.difficultyScores,
    report,
    scoringVersion: SCORING_VERSION,
  };
}
