import { formatPercentPtBr, INSUFFICIENT_DATA_LABEL } from './formatters';

export interface DifficultyLevelScore {
  difficulty: number;
  weight: number;
  total: number;
  answered: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  percentage: number | null;
  percentageFormatted: string;
}

export interface DifficultyGroupMetrics {
  key: 'basic' | 'intermediate' | 'advanced';
  label: string;
  levels: number[];
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  accuracy: number | null;
  accuracyFormatted: string;
}

export type DifficultyPatternKey =
  | 'basic_higher'
  | 'similar'
  | 'moderate_difference'
  | 'atypical_advanced_higher'
  | 'insufficient_data';

export interface DifficultyAnalysisResult {
  pattern: DifficultyPatternKey;
  patternLabel: string;
  isAtypical: boolean;
  minimumQuestionsPerGroup: number;
  canCompareBasicAndAdvanced: boolean;
  groups: {
    basic: DifficultyGroupMetrics;
    intermediate: DifficultyGroupMetrics;
    advanced: DifficultyGroupMetrics;
  };
  difficultyGap: number | null; // Advanced Accuracy - Basic Accuracy (unrounded)
  difficultyGapFormatted: string;
  higherGroup: 'basic' | 'advanced' | 'equal' | null;
  summary: string;
  levels: DifficultyLevelScore[];
}

export const MIN_QUESTIONS_FOR_DIFFICULTY_COMPARISON = 5;

function aggregateGroup(
  key: 'basic' | 'intermediate' | 'advanced',
  label: string,
  levelNumbers: number[],
  levels: DifficultyLevelScore[]
): DifficultyGroupMetrics {
  const matching = levels.filter((l) => levelNumbers.includes(l.difficulty));
  const total = matching.reduce((sum, l) => sum + l.total, 0);
  const correct = matching.reduce((sum, l) => sum + l.correct, 0);
  const incorrect = matching.reduce((sum, l) => sum + l.incorrect, 0);
  const unanswered = matching.reduce((sum, l) => sum + l.unanswered, 0);

  // Exact ratio: total correct / total questions in group (never simple average of level percentages)
  const accuracy = total > 0 ? (correct * 100) / total : null;

  return {
    key,
    label,
    levels: levelNumbers,
    total,
    correct,
    incorrect,
    unanswered,
    accuracy,
    accuracyFormatted: formatPercentPtBr(accuracy),
  };
}

export function analyzeDifficultyPerformance(
  levels: DifficultyLevelScore[],
  minQuestionsPerGroup = MIN_QUESTIONS_FOR_DIFFICULTY_COMPARISON
): DifficultyAnalysisResult {
  const basic = aggregateGroup('basic', 'Questões básicas (níveis 1 e 2)', [1, 2], levels);
  const intermediate = aggregateGroup('intermediate', 'Questões intermediárias (nível 3)', [3], levels);
  const advanced = aggregateGroup('advanced', 'Questões avançadas (níveis 4 e 5)', [4, 5], levels);

  const hasEnoughBasic = basic.total >= minQuestionsPerGroup && basic.accuracy !== null;
  const hasEnoughAdvanced = advanced.total >= minQuestionsPerGroup && advanced.accuracy !== null;
  const canCompare = hasEnoughBasic && hasEnoughAdvanced;

  // Compute exact unrounded gap whenever both accuracies exist
  const difficultyGap =
    basic.accuracy !== null && advanced.accuracy !== null
      ? advanced.accuracy - basic.accuracy
      : null;

  const difficultyGapFormatted =
    difficultyGap !== null
      ? `${difficultyGap > 0 ? '+' : ''}${formatPercentPtBr(difficultyGap).replace('%', '')} pontos percentuais`
      : INSUFFICIENT_DATA_LABEL;

  if (!canCompare || difficultyGap === null) {
    return {
      pattern: 'insufficient_data',
      patternLabel: 'Dados insuficientes para comparação',
      isAtypical: false,
      minimumQuestionsPerGroup: minQuestionsPerGroup,
      canCompareBasicAndAdvanced: false,
      groups: { basic, intermediate, advanced },
      difficultyGap,
      difficultyGapFormatted,
      higherGroup: null,
      summary:
        'Não há quantidade suficiente de questões nos grupos de dificuldade para estabelecer uma comparação adequada.',
      levels,
    };
  }

  const absGap = Math.abs(difficultyGap);
  const higherGroup: 'basic' | 'advanced' | 'equal' =
    difficultyGap > 0 ? 'advanced' : difficultyGap < 0 ? 'basic' : 'equal';

  let pattern: DifficultyPatternKey;
  let patternLabel: string;
  let summary: string;

  if (difficultyGap < -20) {
    // Scenario A: Basic exceeds Advanced by more than 20 pp
    pattern = 'basic_higher';
    patternLabel = 'Melhor desempenho nas questões básicas';
    summary = `O aproveitamento foi maior nas questões de menor dificuldade (${basic.accuracyFormatted} nas básicas contra ${advanced.accuracyFormatted} nas avançadas). Os desafios mais complexos apresentaram menor percentual de acertos nesta tentativa.`;
  } else if (absGap <= 10) {
    // Scenario B: Absolute difference <= 10 pp
    pattern = 'similar';
    patternLabel = 'Desempenho relativamente próximo';
    summary = `O percentual de acertos foi relativamente próximo entre as questões básicas (${basic.accuracyFormatted}) e avançadas (${advanced.accuracyFormatted}).`;
  } else if (absGap <= 20) {
    // Scenario C: Moderate difference (> 10 pp and <= 20 pp)
    pattern = 'moderate_difference';
    patternLabel = 'Diferença moderada entre grupos';
    const higherLabel = higherGroup === 'advanced' ? 'avançadas' : 'básicas';
    summary = `Foi observada uma diferença moderada de aproveitamento entre os grupos de dificuldade, com maior percentual de acertos nas questões ${higherLabel} (${basic.accuracyFormatted} nas básicas e ${advanced.accuracyFormatted} nas avançadas).`;
  } else {
    // Scenario D: Advanced exceeds Basic by more than 20 pp
    pattern = 'atypical_advanced_higher';
    patternLabel = 'Padrão atípico por dificuldade';
    summary = `Foi observado um padrão atípico nesta tentativa: o percentual de acertos nas questões avançadas (${advanced.accuracyFormatted}) foi superior ao das questões básicas (${basic.accuracyFormatted}). Essa diferença pode estar relacionada às categorias das perguntas, estratégias de resposta, variações de atenção, acertos ao acaso ou à classificação interna de dificuldade. Recomenda-se interpretar esse resultado com cautela.`;
  }

  return {
    pattern,
    patternLabel,
    isAtypical: pattern === 'atypical_advanced_higher',
    minimumQuestionsPerGroup: minQuestionsPerGroup,
    canCompareBasicAndAdvanced: true,
    groups: { basic, intermediate, advanced },
    difficultyGap,
    difficultyGapFormatted,
    higherGroup,
    summary,
    levels,
  };
}
