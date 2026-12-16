import { formatDurationPtBr, formatSecondsPtBr, INSUFFICIENT_DATA_LABEL } from './formatters';

export type ResponseSpeedKey =
  | 'exceptionally_short'
  | 'accelerated'
  | 'moderate'
  | 'longer'
  | 'prolonged'
  | 'insufficient_data';

export type ResponseTimeSource =
  | 'measured_per_question'
  | 'estimated_from_session'
  | 'unavailable';

export interface ResponseSpeedThresholds {
  exceptionallyShortMax: number; // < 3s
  acceleratedMax: number;        // 3s to < 10s
  moderateMax: number;           // 10s to < 25s
  longerMax: number;             // 25s to < 45s
  // >= 45s -> prolonged
}

export const DEFAULT_RESPONSE_SPEED_THRESHOLDS: ResponseSpeedThresholds = {
  exceptionallyShortMax: 3,
  acceleratedMax: 10,
  moderateMax: 25,
  longerMax: 45,
};

export interface ResponseTimeMetrics {
  totalSessionSeconds: number | null;
  totalSessionFormatted: string;
  averageSeconds: number | null;
  averageFormatted: string;
  medianSeconds: number | null;
  medianFormatted: string;
  source: ResponseTimeSource;
  sourceLabel: string;
  validTimedAnswersCount: number;
  answeredQuestionsCount: number;
  invalidTimesIgnoredCount: number;
  underThreeSecondsCount: number;
  underThreeSecondsRatio: number | null;
}

export interface ResponseSpeedAnalysis {
  key: ResponseSpeedKey;
  label: string;
  isEstimated: boolean;
  source: ResponseTimeSource;
  sourceLabel: string;
  averageSeconds: number | null;
  averageFormatted: string;
  medianSeconds: number | null;
  medianFormatted: string;
  totalSessionSeconds: number | null;
  totalSessionFormatted: string;
  interpretation: string;
  heuristicNote: string;
  dataLimitation: string | null;
}

export interface ResponseSpeedInput {
  answeredResponseTimes: Array<number | null | undefined>;
  answeredQuestionsCount: number;
  totalSessionSeconds: number | null | undefined;
  thresholds?: ResponseSpeedThresholds;
}

function computeMedian(sortedAscending: number[]): number | null {
  if (sortedAscending.length === 0) return null;
  const mid = Math.floor(sortedAscending.length / 2);
  if (sortedAscending.length % 2 === 1) {
    return sortedAscending[mid];
  }
  return (sortedAscending[mid - 1] + sortedAscending[mid]) / 2;
}

export function computeResponseTimeMetrics(input: ResponseSpeedInput): ResponseTimeMetrics {
  const answeredCount = Math.max(0, Math.floor(input.answeredQuestionsCount || 0));

  // Sanitize total session duration: must be finite and > 0 to be usable as a valid positive duration
  const rawSession = input.totalSessionSeconds;
  const hasValidSessionDuration =
    typeof rawSession === 'number' && Number.isFinite(rawSession) && rawSession > 0;
  const totalSessionSeconds = hasValidSessionDuration ? rawSession : null;

  const validIndividualPositive: number[] = [];
  const validIndividualNonNegative: number[] = [];
  let invalidTimesIgnoredCount = 0;

  for (const raw of input.answeredResponseTimes) {
    if (raw === null || raw === undefined) continue;
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
      invalidTimesIgnoredCount += 1;
      continue;
    }
    validIndividualNonNegative.push(raw);
    if (raw > 0) {
      validIndividualPositive.push(raw);
    }
  }

  let averageSeconds: number | null = null;
  let medianSeconds: number | null = null;
  let source: ResponseTimeSource = 'unavailable';
  let sourceLabel = 'Sem dados válidos de tempo de resposta';
  let underThreeSecondsCount = 0;
  let underThreeSecondsRatio: number | null = null;
  let validTimedAnswersCount = 0;

  if (answeredCount > 0 && validIndividualPositive.length > 0) {
    // Use individual measured question timings when positive measurements exist.
    // Note: if all answered questions have non-negative recorded times (including sub-second 0s alongside >0s),
    // compute across all valid non-negative recordings; otherwise across valid positive recordings.
    const timingSample =
      validIndividualNonNegative.length === answeredCount
        ? validIndividualNonNegative
        : validIndividualPositive;

    const sum = timingSample.reduce((acc, v) => acc + v, 0);
    averageSeconds = sum / timingSample.length;
    const sorted = [...timingSample].sort((a, b) => a - b);
    medianSeconds = computeMedian(sorted);
    validTimedAnswersCount = timingSample.length;
    underThreeSecondsCount = timingSample.filter((v) => v < 3).length;
    underThreeSecondsRatio = underThreeSecondsCount / timingSample.length;
    source = 'measured_per_question';
    sourceLabel = 'Tempo médio medido nas perguntas respondidas';
  } else if (answeredCount > 0 && totalSessionSeconds !== null) {
    // Fallback: estimate from session duration divided by answered questions, explicitly labeled as estimate
    averageSeconds = totalSessionSeconds / answeredCount;
    medianSeconds = null;
    validTimedAnswersCount = 0;
    underThreeSecondsCount = 0;
    underThreeSecondsRatio = null;
    source = 'estimated_from_session';
    sourceLabel = 'Duração média da sessão por pergunta respondida (estimativa)';
  }

  return {
    totalSessionSeconds,
    totalSessionFormatted:
      totalSessionSeconds !== null
        ? formatDurationPtBr(totalSessionSeconds)
        : INSUFFICIENT_DATA_LABEL,
    averageSeconds,
    averageFormatted: formatSecondsPtBr(averageSeconds),
    medianSeconds,
    medianFormatted: formatSecondsPtBr(medianSeconds),
    source,
    sourceLabel,
    validTimedAnswersCount,
    answeredQuestionsCount: answeredCount,
    invalidTimesIgnoredCount,
    underThreeSecondsCount,
    underThreeSecondsRatio,
  };
}

export function analyzeResponseSpeed(
  input: ResponseSpeedInput
): { metrics: ResponseTimeMetrics; analysis: ResponseSpeedAnalysis } {
  const thresholds = input.thresholds || DEFAULT_RESPONSE_SPEED_THRESHOLDS;
  const metrics = computeResponseTimeMetrics(input);

  const heuristicNote =
    'As faixas de velocidade são heurísticas internas desta avaliação e não representam referências científicas ou populacionais. O tempo de resposta não altera a pontuação ponderada.';

  if (metrics.averageSeconds === null) {
    const dataLimitation =
      metrics.answeredQuestionsCount === 0
        ? 'Nenhuma questão foi respondida; não é possível calcular o tempo médio por pergunta.'
        : 'Não há registros válidos de tempo para calcular a velocidade de resposta.';

    return {
      metrics,
      analysis: {
        key: 'insufficient_data',
        label: INSUFFICIENT_DATA_LABEL,
        isEstimated: false,
        source: 'unavailable',
        sourceLabel: metrics.sourceLabel,
        averageSeconds: null,
        averageFormatted: INSUFFICIENT_DATA_LABEL,
        medianSeconds: null,
        medianFormatted: INSUFFICIENT_DATA_LABEL,
        totalSessionSeconds: metrics.totalSessionSeconds,
        totalSessionFormatted: metrics.totalSessionFormatted,
        interpretation:
          'Dados insuficientes para analisar o ritmo de resposta nesta tentativa. Não foram registrados tempos válidos para as questões respondidas.',
        heuristicNote,
        dataLimitation,
      },
    };
  }

  const avg = metrics.averageSeconds;
  const isEstimated = metrics.source === 'estimated_from_session';
  const dataLimitation = isEstimated
    ? 'Tempos individuais por questão não estavam disponíveis; a velocidade foi estimada dividindo a duração total da sessão pela quantidade de perguntas respondidas.'
    : metrics.invalidTimesIgnoredCount > 0
    ? `${metrics.invalidTimesIgnoredCount} registro(s) de tempo inválido(s) foram desconsiderados no cálculo.`
    : null;

  let key: ResponseSpeedKey;
  let label: string;
  let interpretation: string;

  if (avg < thresholds.exceptionallyShortMax) {
    key = 'exceptionally_short';
    label = 'Tempo excepcionalmente curto';
    interpretation = isEstimated
      ? `A duração média estimada da sessão por pergunta respondida foi de ${metrics.averageFormatted}, um tempo excepcionalmente curto. Algumas questões podem ter sido respondidas sem tempo suficiente para uma análise detalhada. Recomenda-se interpretar os resultados com cautela.`
      : `O tempo médio registrado nesta tentativa foi de ${metrics.averageFormatted}, considerado excepcionalmente curto. Algumas questões podem ter sido respondidas sem tempo suficiente para uma análise detalhada. Recomenda-se interpretar os resultados com cautela.`;
  } else if (avg < thresholds.acceleratedMax) {
    key = 'accelerated';
    label = 'Ritmo acelerado';
    interpretation =
      'O participante apresentou um ritmo acelerado de resposta. Reservar alguns segundos adicionais para analisar as alternativas pode ajudar a reduzir possíveis erros por pressa.';
  } else if (avg < thresholds.moderateMax) {
    key = 'moderate';
    label = 'Ritmo moderado';
    interpretation =
      'O participante apresentou um ritmo moderado de resolução, considerando os parâmetros internos desta avaliação.';
  } else if (avg < thresholds.longerMax) {
    key = 'longer';
    label = 'Ritmo mais prolongado';
    interpretation =
      'O participante utilizou mais tempo para responder às questões. Esse comportamento pode refletir diferentes estratégias de resolução e não representa necessariamente uma dificuldade cognitiva.';
  } else {
    key = 'prolonged';
    label = 'Ritmo prolongado';
    interpretation =
      'O tempo médio de resposta foi prolongado em relação às faixas internas deste teste. O tempo registrado não permite, isoladamente, concluir quais fatores influenciaram a resolução das questões.';
  }

  return {
    metrics,
    analysis: {
      key,
      label,
      isEstimated,
      source: metrics.source,
      sourceLabel: metrics.sourceLabel,
      averageSeconds: metrics.averageSeconds,
      averageFormatted: metrics.averageFormatted,
      medianSeconds: metrics.medianSeconds,
      medianFormatted: metrics.medianFormatted,
      totalSessionSeconds: metrics.totalSessionSeconds,
      totalSessionFormatted: metrics.totalSessionFormatted,
      interpretation,
      heuristicNote,
      dataLimitation,
    },
  };
}
