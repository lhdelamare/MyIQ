import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CategoryKey,
  EvaluatedQuestionItem,
  generateCognitiveReport,
  SCORING_VERSION,
} from '../reportGenerator';
import { getPerformanceClassification } from '../performanceClassification';
import {
  CATEGORY_ORDER,
  DIFFICULTY_WEIGHTS,
  ScoringDataInconsistencyError,
  validateConsolidatedData,
} from '../scoring';
import {
  formatNumberPtBr,
  formatPercentPtBr,
  formatScorePtBr,
  formatSecondsPtBr,
  INSUFFICIENT_DATA_LABEL,
} from '../formatters';

function assertNoInvalidNumbers(obj: unknown, path = 'root'): void {
  if (typeof obj === 'number') {
    assert.ok(Number.isFinite(obj), `Valor não-finito (NaN/Infinity) em ${path}: ${obj}`);
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => assertNoInvalidNumbers(v, `${path}[${i}]`));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      assertNoInvalidNumbers(v, `${path}.${k}`);
    }
  }
}

function assertValidPercentages(report: ReturnType<typeof generateCognitiveReport>['report']): void {
  const pctFields = [
    report.accuracy,
    report.answeredAccuracy,
    report.errorRate,
    report.weightedScore,
    report.completionRate,
    ...report.categoryScores.map((c) => c.percentage),
    ...report.difficultyScores.map((d) => d.percentage),
    report.difficultyAnalysis.groups.basic.accuracy,
    report.difficultyAnalysis.groups.intermediate.accuracy,
    report.difficultyAnalysis.groups.advanced.accuracy,
  ];
  for (const val of pctFields) {
    if (val !== null) {
      assert.ok(Number.isFinite(val), `Percentual inválido: ${val}`);
      assert.ok(val >= 0 && val <= 100, `Percentual fora de 0..100: ${val}`);
    }
  }
  assertNoInvalidNumbers(report);
}

/**
 * Builds the exact 40-question dataset from the real Cogniva regression case (Section 13):
 * Categories:
 *  - visual_matrix: 12 (4 correct)
 *  - visual_sequence: 8 (2 correct)
 *  - spatial_reasoning: 8 (3 correct)
 *  - numerical_reasoning: 6 (2 correct)
 *  - logical_reasoning: 6 (0 correct)
 * Difficulties:
 *  - Level 1: 8 (1 correct) -> weight 1.00
 *  - Level 2: 11 (2 correct) -> weight 1.25
 *  - Level 3: 9 (3 correct) -> weight 1.50
 *  - Level 4: 6 (1 correct) -> weight 1.75
 *  - Level 5: 6 (4 correct) -> weight 2.00
 * Total: 40 answered, 11 correct, 29 incorrect, 0 unanswered, session = 76s, no per-question times.
 */
function buildRealRegressionItems(): EvaluatedQuestionItem[] {
  // Exact 40-item matrix satisfying BOTH category totals/corrects AND difficulty totals/corrects:
  // Corrects (11):
  //   L1 (1): visual_matrix (1)
  //   L2 (2): visual_matrix (1), visual_sequence (1)
  //   L3 (3): visual_matrix (1), visual_sequence (1), spatial_reasoning (1)
  //   L4 (1): spatial_reasoning (1)
  //   L5 (4): visual_matrix (1), spatial_reasoning (1), numerical_reasoning (2)
  //   => Categories correct: VM=4, VS=2, SR=3, NR=2, LR=0 (sum = 11)
  //   => Levels correct: L1=1, L2=2, L3=3, L4=1, L5=4 (sum = 11)
  // Totals (40):
  //   L1 (8): VM=2, VS=2, SR=2, NR=1, LR=1
  //   L2 (11): VM=3, VS=2, SR=2, NR=2, LR=2
  //   L3 (9): VM=3, VS=2, SR=2, NR=1, LR=1
  //   L4 (6): VM=2, VS=1, SR=1, NR=1, LR=1
  //   L5 (6): VM=2, VS=1, SR=1, NR=1, LR=1 -> Wait: NR needs 2 correct in L5, so put NR=2 in L5 and adjust L2/L5!
  // Let's make NR=2 in L5, VM=1 in L5, SR=1 in L5, VS=1 in L5, LR=1 in L5 (sum=6)
  // And adjust L2 so VM=4, VS=2, SR=2, NR=1, LR=2 (sum=11):
  //   Category totals:
  //     VM: 2+4+3+2+1 = 12 (correct: L1=1, L2=1, L3=1, L4=0, L5=1 => 4)
  //     VS: 2+2+2+1+1 = 8  (correct: L1=0, L2=1, L3=1, L4=0, L5=0 => 2)
  //     SR: 2+2+2+1+1 = 8  (correct: L1=0, L2=0, L3=1, L4=1, L5=1 => 3)
  //     NR: 1+1+1+1+2 = 6  (correct: L1=0, L2=0, L3=0, L4=0, L5=2 => 2)
  //     LR: 1+2+1+1+1 = 6  (correct: 0)
  //   Level totals:
  //     L1: 2+2+2+1+1 = 8  (correct: 1)
  //     L2: 4+2+2+1+2 = 11 (correct: 2)
  //     L3: 3+2+2+1+1 = 9  (correct: 3)
  //     L4: 2+1+1+1+1 = 6  (correct: 1)
  //     L5: 1+1+1+2+1 = 6  (correct: 4)
  const spec: Array<{ cat: CategoryKey; diff: number; total: number; correct: number }> = [
    { cat: 'visual_matrix', diff: 1, total: 2, correct: 1 },
    { cat: 'visual_matrix', diff: 2, total: 4, correct: 1 },
    { cat: 'visual_matrix', diff: 3, total: 3, correct: 1 },
    { cat: 'visual_matrix', diff: 4, total: 2, correct: 0 },
    { cat: 'visual_matrix', diff: 5, total: 1, correct: 1 },

    { cat: 'visual_sequence', diff: 1, total: 2, correct: 0 },
    { cat: 'visual_sequence', diff: 2, total: 2, correct: 1 },
    { cat: 'visual_sequence', diff: 3, total: 2, correct: 1 },
    { cat: 'visual_sequence', diff: 4, total: 1, correct: 0 },
    { cat: 'visual_sequence', diff: 5, total: 1, correct: 0 },

    { cat: 'spatial_reasoning', diff: 1, total: 2, correct: 0 },
    { cat: 'spatial_reasoning', diff: 2, total: 2, correct: 0 },
    { cat: 'spatial_reasoning', diff: 3, total: 2, correct: 1 },
    { cat: 'spatial_reasoning', diff: 4, total: 1, correct: 1 },
    { cat: 'spatial_reasoning', diff: 5, total: 1, correct: 1 },

    { cat: 'numerical_reasoning', diff: 1, total: 1, correct: 0 },
    { cat: 'numerical_reasoning', diff: 2, total: 1, correct: 0 },
    { cat: 'numerical_reasoning', diff: 3, total: 1, correct: 0 },
    { cat: 'numerical_reasoning', diff: 4, total: 1, correct: 0 },
    { cat: 'numerical_reasoning', diff: 5, total: 2, correct: 2 },

    { cat: 'logical_reasoning', diff: 1, total: 1, correct: 0 },
    { cat: 'logical_reasoning', diff: 2, total: 2, correct: 0 },
    { cat: 'logical_reasoning', diff: 3, total: 1, correct: 0 },
    { cat: 'logical_reasoning', diff: 4, total: 1, correct: 0 },
    { cat: 'logical_reasoning', diff: 5, total: 1, correct: 0 },
  ];

  const items: EvaluatedQuestionItem[] = [];
  let seq = 1;
  for (const row of spec) {
    for (let i = 0; i < row.total; i++) {
      items.push({
        questionId: `reg-q-${seq++}`,
        category: row.cat,
        difficulty: row.diff,
        answered: true,
        isCorrect: i < row.correct,
        responseTimeSeconds: null, // Session duration estimate mode (76s / 40 = 1.9s)
      });
    }
  }
  return items;
}

function buildStandardSet(
  correctPerCategory: Record<CategoryKey, number>,
  totalPerCategory = 4,
  responseTimeSeconds: number | null = 18
): EvaluatedQuestionItem[] {
  const items: EvaluatedQuestionItem[] = [];
  let seq = 1;
  for (const cat of CATEGORY_ORDER) {
    const corr = correctPerCategory[cat];
    for (let i = 0; i < totalPerCategory; i++) {
      items.push({
        questionId: `std-${cat}-${seq++}`,
        category: cat,
        difficulty: (i % 5) + 1,
        answered: true,
        isCorrect: i < corr,
        responseTimeSeconds,
      });
    }
  }
  return items;
}

describe('Algoritmo de Pontuação, Interpretação e Regressão — Cogniva v4', () => {
  it('1. Todas as perguntas corretas', () => {
    const items = buildStandardSet(
      {
        visual_matrix: 8,
        visual_sequence: 8,
        spatial_reasoning: 8,
        numerical_reasoning: 8,
        logical_reasoning: 8,
      },
      8,
      15
    );
    const out = generateCognitiveReport({ items, totalSessionSeconds: 600 });
    assertValidPercentages(out.report);
    assert.equal(out.scoringVersion, SCORING_VERSION);
    assert.equal(out.totalQuestions, 40);
    assert.equal(out.answeredQuestions, 40);
    assert.equal(out.correctAnswers, 40);
    assert.equal(out.incorrectAnswers, 0);
    assert.equal(out.unansweredQuestions, 0);
    assert.equal(out.accuracy, 100);
    assert.equal(out.answeredAccuracy, 100);
    assert.equal(out.weightedScore, 100);
    assert.equal(out.completionRate, 100);
    assert.equal(out.classification.key, 'very_high');
    assert.equal(out.report.accuracyFormatted, '100%');
    assert.equal(out.report.weightedScoreFormatted, '100');
    assert.equal(out.report.attemptQuality.level, 'no_alerts');
    assert.equal(out.report.attemptQuality.totalPoints, 0);
  });

  it('2. Todas as perguntas incorretas', () => {
    const items = buildStandardSet(
      {
        visual_matrix: 0,
        visual_sequence: 0,
        spatial_reasoning: 0,
        numerical_reasoning: 0,
        logical_reasoning: 0,
      },
      6,
      16
    );
    const out = generateCognitiveReport({ items, totalSessionSeconds: 480 });
    assertValidPercentages(out.report);
    assert.equal(out.correctAnswers, 0);
    assert.equal(out.incorrectAnswers, 30);
    assert.equal(out.unansweredQuestions, 0);
    assert.equal(out.accuracy, 0);
    assert.equal(out.answeredAccuracy, 0);
    assert.equal(out.report.errorRate, 100);
    assert.equal(out.weightedScore, 0);
    assert.equal(out.classification.key, 'initial');
    // When all categories are 0%, do not invent observed strengths or priority rankings from nonexistent differences
    assert.equal(out.report.observedStrengths.categories.length, 0);
    assert.equal(out.report.relativeStrengths.categories.length, 0);
    assert.equal(out.report.developmentAreas.categories.length, 0);
  });

  it('3. Nenhuma pergunta respondida', () => {
    const items: EvaluatedQuestionItem[] = CATEGORY_ORDER.flatMap((cat, cIdx) =>
      [1, 2, 3, 4, 5].map((d) => ({
        questionId: `blank-${cIdx}-${d}`,
        category: cat,
        difficulty: d,
        answered: false,
        isCorrect: true, // Even if corruptly marked true, unanswered MUST yield 0 points
        responseTimeSeconds: null,
      }))
    );
    const out = generateCognitiveReport({ items, totalSessionSeconds: 300 });
    assertValidPercentages(out.report);
    assert.equal(out.totalQuestions, 25);
    assert.equal(out.answeredQuestions, 0);
    assert.equal(out.correctAnswers, 0);
    assert.equal(out.unansweredQuestions, 25);
    assert.equal(out.accuracy, 0);
    assert.equal(out.answeredAccuracy, null);
    assert.equal(out.report.answeredAccuracyFormatted, INSUFFICIENT_DATA_LABEL);
    assert.equal(out.weightedScore, 0);
    assert.equal(out.completionRate, 0);
    assert.equal(out.averageTimePerQuestionSeconds, null);
    assert.equal(out.report.responseSpeedAnalysis.key, 'insufficient_data');
    assert.equal(out.report.attemptQuality.level, 'interpret_with_caution');
    // < 50% completion gives 3 pts (mutually exclusive, NOT 5 pts)
    assert.equal(out.report.attemptQuality.totalPoints, 3);
  });

  it('4. Teste parcialmente respondido (Answered Accuracy vs Accuracy e regras exclusivas de conclusão)', () => {
    // 20 questions: 8 answered (6 correct, 2 wrong) -> completion 40% (<50% => 3 pts, NOT 5)
    const items: EvaluatedQuestionItem[] = [];
    for (let i = 0; i < 20; i++) {
      items.push({
        questionId: `partial-${i}`,
        category: CATEGORY_ORDER[i % 5],
        difficulty: (i % 5) + 1,
        answered: i < 8,
        isCorrect: i < 6,
        responseTimeSeconds: i < 8 ? 14 : null,
      });
    }
    const out40 = generateCognitiveReport({ items, totalSessionSeconds: 180 });
    assertValidPercentages(out40.report);
    assert.equal(out40.answeredQuestions, 8);
    assert.equal(out40.unansweredQuestions, 12);
    assert.equal(out40.accuracy, 30); // 6 / 20 * 100
    assert.equal(out40.answeredAccuracy, 75); // 6 / 8 * 100
    assert.equal(out40.completionRate, 40); // 8 / 20 * 100
    assert.equal(
      out40.report.attemptQuality.alerts.filter((a) => a.code.includes('completion')).length,
      1
    );
    assert.equal(
      out40.report.attemptQuality.alerts.find((a) => a.code === 'very_low_completion')?.points,
      3
    );
    assert.ok(out40.report.generalSummary.includes('taxa de conclusão'));

    // Now test 70% completion (<80% and >=50% => 2 pts)
    const items70 = items.map((it, idx) => ({
      ...it,
      answered: idx < 14,
      isCorrect: idx < 10,
      responseTimeSeconds: idx < 14 ? 14 : null,
    }));
    const out70 = generateCognitiveReport({ items: items70, totalSessionSeconds: 220 });
    assert.equal(out70.completionRate, 70);
    assert.equal(
      out70.report.attemptQuality.alerts.find((a) => a.code === 'low_completion')?.points,
      2
    );
  });

  it('5. Pontuação exatamente nos limites das classificações', () => {
    assert.equal(getPerformanceClassification(0).key, 'initial');
    assert.equal(getPerformanceClassification(39.9999).key, 'initial');
    assert.equal(getPerformanceClassification(40).key, 'developing');
    assert.equal(getPerformanceClassification(59.9999).key, 'developing');
    assert.equal(getPerformanceClassification(60).key, 'intermediate');
    assert.equal(getPerformanceClassification(74.9999).key, 'intermediate');
    assert.equal(getPerformanceClassification(75).key, 'high');
    assert.equal(getPerformanceClassification(89.9999).key, 'high');
    assert.equal(getPerformanceClassification(90).key, 'very_high');
    assert.equal(getPerformanceClassification(100).key, 'very_high');
    assert.equal(getPerformanceClassification(null).key, 'insufficient_data');
  });

  it('6. Todas as categorias com desempenho idêntico', () => {
    const items = buildStandardSet(
      {
        visual_matrix: 2,
        visual_sequence: 2,
        spatial_reasoning: 2,
        numerical_reasoning: 2,
        logical_reasoning: 2,
      },
      4,
      15
    );
    const out = generateCognitiveReport({ items, totalSessionSeconds: 300 });
    assertValidPercentages(out.report);
    assert.equal(out.report.relativeStrengths.allEqual, true);
    assert.ok(out.report.relativeStrengths.summary.toLowerCase().includes('uniforme'));
    assert.ok(out.report.generalSummary.toLowerCase().includes('semelhantes'));
  });

  it('7. Empate entre as melhores categorias', () => {
    const items = buildStandardSet(
      {
        visual_matrix: 4, // 100%
        visual_sequence: 4, // 100%
        spatial_reasoning: 2, // 50%
        numerical_reasoning: 2, // 50%
        logical_reasoning: 1, // 25%
      },
      4,
      16
    );
    const out = generateCognitiveReport({ items, totalSessionSeconds: 320 });
    assertValidPercentages(out.report);
    assert.equal(out.report.relativeStrengths.tied, true);
    assert.deepEqual(out.highestCategories, ['visual_matrix', 'visual_sequence']);
    assert.equal(out.report.observedStrengths.categories.length, 2);
    assert.ok(out.report.relativeStrengths.summary.toLowerCase().includes('empate'));
  });

  it('8. Empate entre as categorias de menor desempenho', () => {
    const items = buildStandardSet(
      {
        visual_matrix: 4, // 100%
        visual_sequence: 3, // 75%
        spatial_reasoning: 2, // 50%
        numerical_reasoning: 1, // 25%
        logical_reasoning: 1, // 25%
      },
      4,
      16
    );
    const out = generateCognitiveReport({ items, totalSessionSeconds: 320 });
    assertValidPercentages(out.report);
    assert.equal(out.report.lowestCategories.tied, true);
    assert.deepEqual(out.lowestCategories, ['numerical_reasoning', 'logical_reasoning']);
    assert.ok(out.report.lowestCategories.summary.toLowerCase().includes('empate'));
  });

  it('9. Nenhuma categoria acima de 75% (substitui Pontos Fortes por Melhores Desempenhos Relativos)', () => {
    const items = buildStandardSet(
      {
        visual_matrix: 1, // 25%
        visual_sequence: 1, // 25%
        spatial_reasoning: 2, // 50%
        numerical_reasoning: 1, // 25%
        logical_reasoning: 0, // 0%
      },
      4,
      15
    );
    const out = generateCognitiveReport({ items, totalSessionSeconds: 300 });
    assertValidPercentages(out.report);
    assert.equal(out.report.observedStrengths.hasItems, false);
    assert.equal(out.report.observedStrengths.categories.length, 0);
    assert.equal(out.report.observedStrengths.title, 'Melhores desempenhos relativos');
    assert.equal(out.report.relativeStrengths.categories[0].category, 'spatial_reasoning');
    assert.ok(
      !out.report.relativeStrengths.summary.toLowerCase().includes('principais pontos fortes')
    );
  });

  it('10. Todas as categorias com 100% (não inventa áreas de deficiência)', () => {
    const items = buildStandardSet(
      {
        visual_matrix: 4,
        visual_sequence: 4,
        spatial_reasoning: 4,
        numerical_reasoning: 4,
        logical_reasoning: 4,
      },
      4,
      18
    );
    const out = generateCognitiveReport({ items, totalSessionSeconds: 360 });
    assertValidPercentages(out.report);
    assert.equal(out.report.observedStrengths.categories.length, 5);
    assert.equal(out.report.developmentAreas.hasItems, false);
    assert.equal(out.report.developmentAreas.categories.length, 0);
    assert.equal(out.report.recommendations.length, 0);
  });

  it('11. Tempo médio inferior a 3 segundos (tempo excepcionalmente curto, sem dupla penalidade de velocidade)', () => {
    const items = buildStandardSet(
      {
        visual_matrix: 1,
        visual_sequence: 1,
        spatial_reasoning: 1,
        numerical_reasoning: 1,
        logical_reasoning: 1,
      },
      4,
      2
    );
    const out = generateCognitiveReport({ items, totalSessionSeconds: 40 });
    assertValidPercentages(out.report);
    assert.equal(out.report.responseSpeedAnalysis.key, 'exceptionally_short');
    assert.equal(out.report.responseSpeedAnalysis.label, 'Tempo excepcionalmente curto');
    assert.ok(!out.report.responseSpeedAnalysis.label.toLowerCase().includes('ágil'));
    assert.equal(out.report.responseTime.averageSeconds, 2);
    assert.equal(out.report.responseTime.medianSeconds, 2);
    // Speed alerts must be mutually exclusive: only exceptionally_short_avg_time (3 pts), NOT +2 majority_under_3s!
    const speedAlerts = out.report.attemptQuality.alerts.filter(
      (a) =>
        a.code === 'exceptionally_short_avg_time' ||
        a.code === 'majority_under_3s' ||
        a.code === 'fast_avg_time'
    );
    assert.equal(speedAlerts.length, 1);
    assert.equal(speedAlerts[0].code, 'exceptionally_short_avg_time');
    assert.equal(speedAlerts[0].points, 3);
    assert.equal(out.report.attemptQuality.level, 'interpret_with_caution');
    // Quality alert must prioritize retaking test FIRST in recommendations
    assert.equal(out.report.recommendations[0].type, 'attempt_quality');
  });

  it('12. Tempo médio prolongado (25–<45s e >=45s) sem afetar pontuação nem associar a baixa inteligência', () => {
    const itemsLonger = buildStandardSet(
      {
        visual_matrix: 4,
        visual_sequence: 4,
        spatial_reasoning: 3,
        numerical_reasoning: 4,
        logical_reasoning: 4,
      },
      4,
      35
    );
    const outLonger = generateCognitiveReport({ items: itemsLonger, totalSessionSeconds: 700 });
    assert.equal(outLonger.report.responseSpeedAnalysis.key, 'longer');
    assert.equal(outLonger.report.responseSpeedAnalysis.label, 'Ritmo mais prolongado');

    const itemsProlonged = itemsLonger.map((it) => ({ ...it, responseTimeSeconds: 52 }));
    const outProlonged = generateCognitiveReport({
      items: itemsProlonged,
      totalSessionSeconds: 1040,
    });
    assert.equal(outProlonged.report.responseSpeedAnalysis.key, 'prolonged');
    assert.equal(outProlonged.report.responseSpeedAnalysis.label, 'Ritmo prolongado');
    // Time MUST NEVER alter weighted score
    assert.equal(outLonger.weightedScore, outProlonged.weightedScore);
    assert.equal(outLonger.accuracy, outProlonged.accuracy);
    assert.ok(outProlonged.report.generalSummary.includes('independentemente do ritmo'));
  });

  it('13. Tempo de resposta igual a zero (retorna null / Dados insuficientes, sem NaN)', () => {
    const items = buildStandardSet(
      {
        visual_matrix: 2,
        visual_sequence: 2,
        spatial_reasoning: 2,
        numerical_reasoning: 2,
        logical_reasoning: 2,
      },
      4,
      0
    );
    const out = generateCognitiveReport({ items, totalSessionSeconds: 0 });
    assertValidPercentages(out.report);
    assert.equal(out.averageTimePerQuestionSeconds, null);
    assert.equal(out.medianTimePerQuestionSeconds, null);
    assert.equal(out.totalTimeSeconds, null);
    assert.equal(out.report.responseSpeedAnalysis.key, 'insufficient_data');
    assert.equal(out.report.responseSpeedAnalysis.averageFormatted, INSUFFICIENT_DATA_LABEL);
  });

  it('14. Tempo de resposta negativo ou inválido (-10, NaN, Infinity) é sanitizado com segurança', () => {
    const items: EvaluatedQuestionItem[] = [
      { questionId: 't1', category: 'visual_matrix', difficulty: 1, answered: true, isCorrect: true, responseTimeSeconds: -15 },
      { questionId: 't2', category: 'visual_sequence', difficulty: 2, answered: true, isCorrect: true, responseTimeSeconds: Number.NaN },
      { questionId: 't3', category: 'spatial_reasoning', difficulty: 3, answered: true, isCorrect: false, responseTimeSeconds: Number.POSITIVE_INFINITY },
      { questionId: 't4', category: 'numerical_reasoning', difficulty: 4, answered: true, isCorrect: true, responseTimeSeconds: 12 },
      { questionId: 't5', category: 'logical_reasoning', difficulty: 5, answered: true, isCorrect: false, responseTimeSeconds: 20 },
    ];
    const out = generateCognitiveReport({ items, totalSessionSeconds: -50 });
    assertValidPercentages(out.report);
    assert.equal(out.report.responseTime.invalidTimesIgnoredCount, 3);
    // Average of valid measured times (12, 20) = 16s
    assert.equal(out.report.responseTime.averageSeconds, 16);
    assert.equal(out.report.responseTime.medianSeconds, 16);
    assert.equal(out.totalTimeSeconds, null);
  });

  it('15. Desempenho avançado superior ao básico (Cenário D atípico > 20 pp + 2 pts de alerta)', () => {
    const items: EvaluatedQuestionItem[] = [];
    // 6 basic (levels 1-2): 1 correct (16.67%)
    for (let i = 0; i < 6; i++) {
      items.push({
        questionId: `b-${i}`,
        category: CATEGORY_ORDER[i % 5],
        difficulty: i < 3 ? 1 : 2,
        answered: true,
        isCorrect: i === 0,
        responseTimeSeconds: 15,
      });
    }
    // 6 advanced (levels 4-5): 5 correct (83.33%) => gap = +66.67 pp
    for (let i = 0; i < 6; i++) {
      items.push({
        questionId: `a-${i}`,
        category: CATEGORY_ORDER[i % 5],
        difficulty: i < 3 ? 4 : 5,
        answered: true,
        isCorrect: i < 5,
        responseTimeSeconds: 15,
      });
    }
    const out = generateCognitiveReport({ items, totalSessionSeconds: 180 });
    assertValidPercentages(out.report);
    assert.equal(out.report.difficultyAnalysis.pattern, 'atypical_advanced_higher');
    assert.equal(out.report.difficultyAnalysis.isAtypical, true);
    assert.ok(out.report.difficultyAnalysis.difficultyGap! > 20);
    assert.ok(
      out.report.attemptQuality.alerts.some(
        (a) => a.code === 'atypical_difficulty_pattern' && a.points === 2
      )
    );
  });

  it('16. Desempenho básico superior ao avançado (Cenário A > 20 pp e Cenário B <= 10 pp)', () => {
    const itemsBasicHigher: EvaluatedQuestionItem[] = [];
    for (let i = 0; i < 6; i++) {
      itemsBasicHigher.push({
        questionId: `bh-b-${i}`,
        category: CATEGORY_ORDER[i % 5],
        difficulty: i < 3 ? 1 : 2,
        answered: true,
        isCorrect: i < 5, // 83.33%
        responseTimeSeconds: 14,
      });
      itemsBasicHigher.push({
        questionId: `bh-a-${i}`,
        category: CATEGORY_ORDER[i % 5],
        difficulty: i < 3 ? 4 : 5,
        answered: true,
        isCorrect: i < 2, // 33.33%
        responseTimeSeconds: 18,
      });
    }
    const outA = generateCognitiveReport({ items: itemsBasicHigher, totalSessionSeconds: 192 });
    assert.equal(outA.report.difficultyAnalysis.pattern, 'basic_higher');
    assert.equal(outA.report.difficultyAnalysis.isAtypical, false);

    // Scenario B: close (<= 10 pp)
    const itemsClose = itemsBasicHigher.map((it) => ({
      ...it,
      isCorrect: it.questionId.endsWith('-0') || it.questionId.endsWith('-1') || it.questionId.endsWith('-2'),
    }));
    const outB = generateCognitiveReport({ items: itemsClose, totalSessionSeconds: 192 });
    assert.equal(outB.report.difficultyAnalysis.pattern, 'similar');
    assert.equal(outB.report.difficultyAnalysis.difficultyGap, 0);
  });

  it('17. Ausência de perguntas em determinado nível (retorna null e Cenário E quando < 5 por grupo)', () => {
    const items: EvaluatedQuestionItem[] = [
      { questionId: 'lvl-1', category: 'visual_matrix', difficulty: 1, answered: true, isCorrect: true, responseTimeSeconds: 15 },
      { questionId: 'lvl-2', category: 'visual_sequence', difficulty: 1, answered: true, isCorrect: false, responseTimeSeconds: 15 },
      { questionId: 'lvl-3', category: 'spatial_reasoning', difficulty: 3, answered: true, isCorrect: true, responseTimeSeconds: 15 },
      { questionId: 'lvl-4', category: 'numerical_reasoning', difficulty: 5, answered: true, isCorrect: true, responseTimeSeconds: 15 },
    ];
    const out = generateCognitiveReport({ items, totalSessionSeconds: 60 });
    assertValidPercentages(out.report);
    // Levels 2 and 4 have 0 questions => percentage === null
    const lvl2 = out.difficultyScores.find((d) => d.difficulty === 2)!;
    const lvl4 = out.difficultyScores.find((d) => d.difficulty === 4)!;
    assert.equal(lvl2.total, 0);
    assert.equal(lvl2.percentage, null);
    assert.equal(lvl2.percentageFormatted, INSUFFICIENT_DATA_LABEL);
    assert.equal(lvl4.percentage, null);
    // Fewer than 5 questions in basic/advanced => Scenario E
    assert.equal(out.report.difficultyAnalysis.pattern, 'insufficient_data');
    assert.equal(out.report.difficultyAnalysis.canCompareBasicAndAdvanced, false);
  });

  it('18. Categoria sem perguntas (retorna null / Dados insuficientes e não entra no ranking)', () => {
    const items: EvaluatedQuestionItem[] = [
      { questionId: 'c1', category: 'visual_matrix', difficulty: 1, answered: true, isCorrect: true, responseTimeSeconds: 15 },
      { questionId: 'c2', category: 'visual_matrix', difficulty: 2, answered: true, isCorrect: true, responseTimeSeconds: 15 },
      { questionId: 'c3', category: 'numerical_reasoning', difficulty: 3, answered: true, isCorrect: false, responseTimeSeconds: 15 },
    ];
    const out = generateCognitiveReport({ items, totalSessionSeconds: 45 });
    assertValidPercentages(out.report);
    const missing = out.categoryScores.find((c) => c.category === 'logical_reasoning')!;
    assert.equal(missing.total, 0);
    assert.equal(missing.percentage, null);
    assert.equal(missing.percentageFormatted, INSUFFICIENT_DATA_LABEL);
    assert.equal(missing.classification.key, 'insufficient_data');
    assert.ok(out.report.dataNotes.missingCategories.some((m) => m.category === 'logical_reasoning'));
    assert.ok(!out.lowestCategories.includes('logical_reasoning'));
  });

  it('19. Dados históricos de perguntas posteriormente editadas (preserva pesos/dificuldades do snapshot)', () => {
    // Even if admin later changes question difficulty from 5 to 1 in the catalog,
    // the historical session snapshot keeps difficulty=5 and weight=2.00
    const historicalSnapshotItems: EvaluatedQuestionItem[] = [
      { questionId: 'hist-1', category: 'visual_matrix', difficulty: 5, weight: DIFFICULTY_WEIGHTS[5], answered: true, isCorrect: true, responseTimeSeconds: 18 },
      { questionId: 'hist-2', category: 'visual_sequence', difficulty: 1, weight: DIFFICULTY_WEIGHTS[1], answered: true, isCorrect: false, responseTimeSeconds: 12 },
    ];
    const out = generateCognitiveReport({ items: historicalSnapshotItems, totalSessionSeconds: 30 });
    assertValidPercentages(out.report);
    // Earned 2.00 / Total 3.00 = 66.6666...%
    assert.ok(Math.abs(out.weightedScore! - (2 / 3) * 100) < 1e-9);
    assert.equal(out.report.weightedScoreFormatted, '66,7');
  });

  it('20. Dados inconsistentes entre totais e categorias lançam erro explícito sem gerar relatório enganoso', () => {
    assert.throws(
      () =>
        validateConsolidatedData({
          totalQuestions: 40,
          correctAnswers: 11,
          incorrectAnswers: 29,
          unansweredQuestions: 0,
          categoryTotals: {
            visual_matrix: { total: 10, correct: 4 }, // Sum is 30 != 40!
            visual_sequence: { total: 5, correct: 2 },
            spatial_reasoning: { total: 5, correct: 3 },
            numerical_reasoning: { total: 5, correct: 2 },
            logical_reasoning: { total: 5, correct: 0 },
          },
        }),
      ScoringDataInconsistencyError
    );

    assert.throws(
      () =>
        generateCognitiveReport({
          items: [
            {
              questionId: 'bad-diff',
              category: 'visual_matrix',
              difficulty: 9, // invalid difficulty
              answered: true,
              isCorrect: true,
            },
          ],
          totalSessionSeconds: 20,
        }),
      ScoringDataInconsistencyError
    );
  });

  it('21. Respostas duplicadas são deduplicadas sem inflar totais ou pesos', () => {
    const items: EvaluatedQuestionItem[] = [
      { questionId: 'dup-1', category: 'visual_matrix', difficulty: 2, answered: true, isCorrect: false, responseTimeSeconds: 10 },
      { questionId: 'dup-1', category: 'visual_matrix', difficulty: 2, answered: true, isCorrect: true, responseTimeSeconds: 16 },
      { questionId: 'dup-2', category: 'logical_reasoning', difficulty: 3, answered: true, isCorrect: false, responseTimeSeconds: 14 },
    ];
    const out = generateCognitiveReport({ items, totalSessionSeconds: 30 });
    assertValidPercentages(out.report);
    assert.equal(out.totalQuestions, 2);
    assert.equal(out.correctAnswers, 1);
    assert.equal(out.incorrectAnswers, 1);
    assert.equal(out.report.dataNotes.duplicateAnswersRemoved, 1);
  });

  it('22. Determinismo e idempotência lógica (múltiplas execuções produzem saída idêntica)', () => {
    const items = buildRealRegressionItems();
    const run1 = generateCognitiveReport({ items, totalSessionSeconds: 76 });
    const run2 = generateCognitiveReport({ items, totalSessionSeconds: 76 });
    assert.deepEqual(run1.report, run2.report);
  });

  it('23. CASO REAL DE REGRESSÃO (40 questões, 11 acertos, 76s) — valida todos os números e interpretações esperadas', () => {
    const items = buildRealRegressionItems();
    const out = generateCognitiveReport({ items, totalSessionSeconds: 76 });
    const r = out.report;
    assertValidPercentages(r);

    // Formatação pt-BR verificada
    assert.equal(formatScorePtBr(30.73593), '30,7');
    assert.equal(formatPercentPtBr(33.333333), '33,3%');
    assert.equal(formatPercentPtBr(37.5), '37,5%');
    assert.equal(formatSecondsPtBr(1.9), '1,9 segundos');
    assert.equal(formatPercentPtBr(100.0), '100%');
    assert.equal(formatNumberPtBr(30.74), '30,7');

    // Contagens gerais
    assert.equal(out.totalQuestions, 40);
    assert.equal(out.answeredQuestions, 40);
    assert.equal(out.correctAnswers, 11);
    assert.equal(out.incorrectAnswers, 29);
    assert.equal(out.unansweredQuestions, 0);

    // Percentual geral de acertos: 27,5%
    assert.equal(out.accuracy, 27.5);
    assert.equal(r.accuracyFormatted, '27,5%');
    assert.equal(out.answeredAccuracy, 27.5);

    // Pesos: obtidos = 17,75; máximos = 57,75
    assert.equal(r.metrics.earnedWeight, 17.75);
    assert.equal(r.metrics.totalWeight, 57.75);

    // Pontuação ponderada: ~30,73593 -> exibida: 30,7
    assert.ok(Math.abs(out.weightedScore! - (17.75 / 57.75) * 100) < 1e-9);
    assert.equal(r.weightedScoreFormatted, '30,7');

    // Taxa de conclusão: 100%
    assert.equal(out.completionRate, 100);
    assert.equal(r.completionRateFormatted, '100%');

    // Duração média da sessão por pergunta respondida: 1,9 segundos (estimativa!)
    assert.equal(r.responseTime.averageSeconds, 1.9);
    assert.equal(r.responseTime.averageFormatted, '1,9 segundos');
    assert.equal(r.responseTime.source, 'estimated_from_session');
    assert.equal(r.responseSpeedAnalysis.isEstimated, true);
    assert.equal(r.responseSpeedAnalysis.key, 'exceptionally_short');
    assert.equal(r.responseSpeedAnalysis.label, 'Tempo excepcionalmente curto');

    // Classificação geral (baseada na pontuação ponderada): desempenho inicial
    assert.equal(r.performanceClassification.key, 'initial');
    assert.equal(r.performanceClassification.label, 'Desempenho inicial');
    assert.equal(r.performanceClassification.metricSource, 'weighted_score');

    // Grupos de dificuldade (sem arredondamento intermediário!):
    // Básicas (L1+L2 = 8+11 = 19; acertos = 1+2 = 3): 3/19*100 = 15.78947368...% -> "15,8%"
    // Intermediárias (L3 = 9; acertos = 3): 3/9*100 = 33.333333...% -> "33,3%"
    // Avançadas (L4+L5 = 6+6 = 12; acertos = 1+4 = 5): 5/12*100 = 41.666666...% -> "41,7%"
    const g = r.difficultyAnalysis.groups;
    assert.equal(g.basic.total, 19);
    assert.equal(g.basic.correct, 3);
    assert.ok(Math.abs(g.basic.accuracy! - (3 / 19) * 100) < 1e-9);
    assert.equal(g.basic.accuracyFormatted, '15,8%');

    assert.equal(g.intermediate.total, 9);
    assert.equal(g.intermediate.correct, 3);
    assert.ok(Math.abs(g.intermediate.accuracy! - (3 / 9) * 100) < 1e-9);
    assert.equal(g.intermediate.accuracyFormatted, '33,3%');

    assert.equal(g.advanced.total, 12);
    assert.equal(g.advanced.correct, 5);
    assert.ok(Math.abs(g.advanced.accuracy! - (5 / 12) * 100) < 1e-9);
    assert.equal(g.advanced.accuracyFormatted, '41,7%');

    // Diferença entre avançadas e básicas: ~25,87719 pp => padrão atípico!
    const expectedGap = (5 / 12) * 100 - (3 / 19) * 100;
    assert.ok(Math.abs(r.difficultyAnalysis.difficultyGap! - expectedGap) < 1e-9);
    assert.equal(r.difficultyAnalysis.pattern, 'atypical_advanced_higher');
    assert.equal(r.difficultyAnalysis.isAtypical, true);

    // Melhor desempenho relativo: Raciocínio espacial (37,5%)
    assert.equal(r.relativeStrengths.categories.length, 1);
    assert.equal(r.relativeStrengths.categories[0].category, 'spatial_reasoning');
    assert.equal(r.relativeStrengths.categories[0].percentage, 37.5);
    assert.equal(r.relativeStrengths.categories[0].percentageFormatted, '37,5%');

    // Menor desempenho observado: Raciocínio lógico (0%)
    assert.equal(r.lowestCategories.categories.length, 1);
    assert.equal(r.lowestCategories.categories[0].category, 'logical_reasoning');
    assert.equal(r.lowestCategories.categories[0].percentage, 0);

    // Pontos fortes observados: NENHUM (nenhuma categoria >= 75%)
    assert.equal(r.observedStrengths.hasItems, false);
    assert.equal(r.observedStrengths.categories.length, 0);
    assert.equal(r.observedStrengths.title, 'Melhores desempenhos relativos');

    // Qualidade da tentativa: Interpretar com cautela (3 pts tempo + 2 pts dificuldade = 5 pts)
    assert.equal(r.attemptQuality.level, 'interpret_with_caution');
    assert.equal(r.attemptQuality.label, 'Interpretar com cautela');
    assert.equal(r.attemptQuality.totalPoints, 5);

    // Interpretação esperada preserva todos os fatos, números e cautela
    const summary = r.summary.general;
    assert.ok(summary.includes('11 acertos em 40 questões'));
    assert.ok(summary.includes('27,5%'));
    assert.ok(summary.includes('30,7'));
    assert.ok(summary.toLowerCase().includes('raciocínio espacial'));
    assert.ok(summary.includes('37,5%'));
    assert.ok(summary.toLowerCase().includes('raciocínio lógico'));
    assert.ok(summary.includes('1,9 segundos'));
    assert.ok(summary.toLowerCase().includes('padrão atípico'));
    assert.ok(summary.includes('41,7%'));
    assert.ok(summary.includes('15,8%'));
    assert.ok(summary.toLowerCase().includes('realizar novamente'));

    // Limitações metodológicas obrigatórias
    assert.ok(r.methodologicalLimitations.length >= 6);
    assert.ok(r.disclaimer.toLowerCase().includes('informativo e recreativo'));
    assert.ok(r.disclaimer.toLowerCase().includes('não representa uma pontuação de qi'));
  });
});
