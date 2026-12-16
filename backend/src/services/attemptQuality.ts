import { DifficultyAnalysisResult } from './difficultyAnalysis';
import { formatPercentPtBr, formatSecondsPtBr } from './formatters';
import { ResponseSpeedAnalysis, ResponseTimeMetrics } from './responseSpeed';

export type AttemptQualityLevel =
  | 'no_alerts'
  | 'attention_recommended'
  | 'interpret_with_caution';

export type AttemptQualityAlertCode =
  | 'exceptionally_short_avg_time'
  | 'majority_under_3s'
  | 'fast_avg_time'
  | 'very_low_completion'
  | 'low_completion'
  | 'atypical_difficulty_pattern';

export interface AttemptQualityAlert {
  code: AttemptQualityAlertCode;
  title: string;
  points: number;
  explanation: string;
}

export interface AttemptQualityConfig {
  exceptionallyShortAvgMaxSeconds: number; // < 3s -> 3 pts
  fastAvgMaxSeconds: number;               // 3s..<10s -> 1 pt
  lowCompletionThresholdPct: number;       // < 80% -> 2 pts
  veryLowCompletionThresholdPct: number;   // < 50% -> 3 pts
  atypicalDifficultyGapPp: number;         // > 20 pp -> 2 pts
  majorityFastRatio: number;               // >= 0.50 answers < 3s -> 2 pts
  points: {
    exceptionallyShortAvg: number;
    fastAvg: number;
    lowCompletion: number;
    veryLowCompletion: number;
    atypicalDifficulty: number;
    majorityUnder3s: number;
  };
}

export const DEFAULT_ATTEMPT_QUALITY_CONFIG: AttemptQualityConfig = {
  exceptionallyShortAvgMaxSeconds: 3,
  fastAvgMaxSeconds: 10,
  lowCompletionThresholdPct: 80,
  veryLowCompletionThresholdPct: 50,
  atypicalDifficultyGapPp: 20,
  majorityFastRatio: 0.5,
  points: {
    exceptionallyShortAvg: 3,
    fastAvg: 1,
    lowCompletion: 2,
    veryLowCompletion: 3,
    atypicalDifficulty: 2,
    majorityUnder3s: 2,
  },
};

export interface AttemptQualityResult {
  level: AttemptQualityLevel;
  label: string;
  totalPoints: number;
  hasRelevantAlerts: boolean;
  alerts: AttemptQualityAlert[];
  recommendations: string[];
  dataLimitations: string[];
  methodologicalNote: string;
}

export interface AttemptQualityInput {
  completionRate: number | null;
  totalQuestions: number;
  answeredQuestions: number;
  responseTime: ResponseTimeMetrics;
  responseSpeed: ResponseSpeedAnalysis;
  difficultyAnalysis: DifficultyAnalysisResult;
  config?: AttemptQualityConfig;
}

export function evaluateAttemptQuality(input: AttemptQualityInput): AttemptQualityResult {
  const cfg = input.config || DEFAULT_ATTEMPT_QUALITY_CONFIG;
  const alerts: AttemptQualityAlert[] = [];
  const dataLimitations: string[] = [];
  const recommendations: string[] = [];

  // 1. Speed-related rules (mutually exclusive — never stack overlapping speed alerts!)
  const avgSec = input.responseTime.averageSeconds;
  const hasIndividualRatio =
    input.responseTime.source === 'measured_per_question' &&
    input.responseTime.validTimedAnswersCount > 0 &&
    input.responseTime.underThreeSecondsRatio !== null;

  if (avgSec === null) {
    dataLimitations.push(
      'Não foi possível avaliar regras de velocidade por falta de registros válidos de tempo.'
    );
  } else {
    if (input.responseTime.source === 'estimated_from_session') {
      dataLimitations.push(
        'Tempos individuais por questão não estavam disponíveis; a proporção de respostas abaixo de 3 segundos não pôde ser avaliada diretamente e a velocidade média foi estimada a partir da duração total da sessão.'
      );
    }

    if (avgSec < cfg.exceptionallyShortAvgMaxSeconds) {
      alerts.push({
        code: 'exceptionally_short_avg_time',
        title: 'Tempo médio excepcionalmente curto',
        points: cfg.points.exceptionallyShortAvg,
        explanation:
          input.responseTime.source === 'estimated_from_session'
            ? `A duração média estimada da sessão por pergunta respondida foi de ${formatSecondsPtBr(
                avgSec
              )} (abaixo de 3 segundos), indicando possível leitura superficial das questões.`
            : `O tempo médio por pergunta respondida foi de ${formatSecondsPtBr(
                avgSec
              )} (abaixo de 3 segundos), indicando possível resolução sem análise detalhada.`,
      });
    } else if (
      hasIndividualRatio &&
      input.responseTime.underThreeSecondsRatio! >= cfg.majorityFastRatio
    ) {
      // Applied only when average time >= 3s so the two speed alerts do not double-count the same behavior
      const pctUnder3 = formatPercentPtBr(input.responseTime.underThreeSecondsRatio! * 100);
      alerts.push({
        code: 'majority_under_3s',
        title: 'Alta proporção de respostas muito rápidas',
        points: cfg.points.majorityUnder3s,
        explanation: `${pctUnder3} das respostas com tempo registrado foram fornecidas em menos de 3 segundos.`,
      });
    } else if (avgSec < cfg.fastAvgMaxSeconds) {
      alerts.push({
        code: 'fast_avg_time',
        title: 'Ritmo médio acelerado',
        points: cfg.points.fastAvg,
        explanation: `O tempo médio por pergunta respondida foi de ${formatSecondsPtBr(
          avgSec
        )} (entre 3 e menos de 10 segundos), o que pode aumentar a chance de erros por pressa.`,
      });
    }
  }

  // 2. Completion rate rules (mutually exclusive: < 50% yields 3 pts, NOT 5 pts)
  if (input.completionRate === null || input.totalQuestions <= 0) {
    dataLimitations.push(
      'Não foi possível avaliar a taxa de conclusão porque não há questões apresentadas.'
    );
  } else if (input.completionRate < cfg.veryLowCompletionThresholdPct) {
    alerts.push({
      code: 'very_low_completion',
      title: 'Taxa de conclusão muito baixa',
      points: cfg.points.veryLowCompletion,
      explanation: `Apenas ${formatPercentPtBr(
        input.completionRate
      )} das questões apresentadas foram respondidas (${input.answeredQuestions} de ${
        input.totalQuestions
      }). Questões sem resposta não somam pontos e reduzem a representatividade do perfil.`,
    });
  } else if (input.completionRate < cfg.lowCompletionThresholdPct) {
    alerts.push({
      code: 'low_completion',
      title: 'Taxa de conclusão reduzida',
      points: cfg.points.lowCompletion,
      explanation: `Foram respondidas ${formatPercentPtBr(
        input.completionRate
      )} das questões (${input.answeredQuestions} de ${
        input.totalQuestions
      }), o que limita a leitura completa do desempenho em todas as categorias.`,
    });
  }

  // 3. Difficulty inversion rule (only if both basic and advanced have >= 5 questions)
  if (!input.difficultyAnalysis.canCompareBasicAndAdvanced) {
    dataLimitations.push(
      'Não há quantidade mínima de questões (5 por grupo) nas faixas básica e avançada para avaliar inversão por dificuldade.'
    );
  } else if (
    input.difficultyAnalysis.difficultyGap !== null &&
    input.difficultyAnalysis.difficultyGap > cfg.atypicalDifficultyGapPp
  ) {
    alerts.push({
      code: 'atypical_difficulty_pattern',
      title: 'Padrão atípico por dificuldade',
      points: cfg.points.atypicalDifficulty,
      explanation: `O aproveitamento nas questões avançadas (${input.difficultyAnalysis.groups.advanced.accuracyFormatted}) superou o das questões básicas (${input.difficultyAnalysis.groups.basic.accuracyFormatted}) em mais de 20 pontos percentuais.`,
    });
  }

  const totalPoints = alerts.reduce((sum, a) => sum + a.points, 0);

  let level: AttemptQualityLevel;
  let label: string;
  if (totalPoints === 0) {
    level = 'no_alerts';
    label = 'Sem alertas identificados';
  } else if (totalPoints <= 2) {
    level = 'attention_recommended';
    label = 'Atenção recomendada';
  } else {
    level = 'interpret_with_caution';
    label = 'Interpretar com cautela';
  }

  // Recommendations aligned with identified alerts
  if (totalPoints >= 3) {
    recommendations.push(
      'Realize novamente a avaliação em um ambiente tranquilo, reservando tempo suficiente para analisar cada enunciado e figura antes de responder.'
    );
  }
  if (
    alerts.some(
      (a) => a.code === 'very_low_completion' || a.code === 'low_completion'
    )
  ) {
    recommendations.push(
      'Em uma nova tentativa, tente responder a todas as questões apresentadas, usando o botão "Pular" para voltar depois aos itens mais demorados.'
    );
  }
  if (alerts.some((a) => a.code === 'fast_avg_time')) {
    recommendations.push(
      'Dedicar alguns segundos adicionais para verificar as alternativas antes de confirmar pode ajudar a evitar erros por pressa.'
    );
  }
  if (alerts.some((a) => a.code === 'atypical_difficulty_pattern')) {
    recommendations.push(
      'Considere os resultados por categoria e nível de dificuldade em conjunto antes de tirar conclusões sobre o desempenho observado.'
    );
  }
  if (totalPoints === 0) {
    recommendations.push(
      'Nenhum alerta heurístico foi acionado nesta tentativa; ainda assim, interprete os indicadores apenas como um retrato informativo deste conjunto específico de questões.'
    );
  }

  return {
    level,
    label,
    totalPoints,
    hasRelevantAlerts: totalPoints >= 3,
    alerts,
    recommendations,
    dataLimitations,
    methodologicalNote:
      'Os pontos de alerta são regras heurísticas internas de sinalização e não constituem uma medida científica de confiabilidade. A ausência de alertas não representa garantia de validade psicológica do resultado.',
  };
}
