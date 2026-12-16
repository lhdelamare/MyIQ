export type PerformanceBandKey =
  | 'initial'
  | 'developing'
  | 'intermediate'
  | 'high'
  | 'very_high'
  | 'insufficient_data';

export type CategoryStrengthBandKey =
  | 'initial'
  | 'developing'
  | 'intermediate'
  | 'observed_strength'
  | 'highlight'
  | 'insufficient_data';

export type ClassificationMetricSource = 'weighted_score' | 'category_accuracy';

export interface PerformanceClassification {
  key: PerformanceBandKey;
  label: string;
  rangeLabel: string;
  internalNote: string;
  metricSource: ClassificationMetricSource;
  metricDescription: string;
}

export interface CategoryStrengthClassification {
  key: CategoryStrengthBandKey;
  label: string;
  rangeLabel: string;
  isStrength: boolean;
}

export const INTERNAL_CLASSIFICATION_NOTE =
  'Classificação interna da plataforma neste teste (não representa classificação científica de inteligência).';

export const PERFORMANCE_BANDS: Record<
  Exclude<PerformanceBandKey, 'insufficient_data'>,
  Omit<PerformanceClassification, 'metricSource' | 'metricDescription'>
> = {
  initial: {
    key: 'initial',
    label: 'Desempenho inicial',
    rangeLabel: '0 até menos de 40',
    internalNote: INTERNAL_CLASSIFICATION_NOTE,
  },
  developing: {
    key: 'developing',
    label: 'Desempenho em desenvolvimento',
    rangeLabel: '40 até menos de 60',
    internalNote: INTERNAL_CLASSIFICATION_NOTE,
  },
  intermediate: {
    key: 'intermediate',
    label: 'Desempenho intermediário',
    rangeLabel: '60 até menos de 75',
    internalNote: INTERNAL_CLASSIFICATION_NOTE,
  },
  high: {
    key: 'high',
    label: 'Desempenho elevado',
    rangeLabel: '75 até menos de 90',
    internalNote: INTERNAL_CLASSIFICATION_NOTE,
  },
  very_high: {
    key: 'very_high',
    label: 'Desempenho muito elevado',
    rangeLabel: '90 até 100',
    internalNote: INTERNAL_CLASSIFICATION_NOTE,
  },
};

/**
 * Centralized classification function used for both general weighted score (0..100)
 * and individual category accuracy percentages (0..100%).
 * Does NOT round intermediate values before evaluating boundaries.
 */
export function getPerformanceClassification(
  score: number | null | undefined,
  metricSource: ClassificationMetricSource = 'weighted_score'
): PerformanceClassification {
  const metricDescription =
    metricSource === 'weighted_score'
      ? 'Baseada na pontuação ponderada geral (escala interna de 0 a 100).'
      : 'Baseada no percentual de acertos observado na categoria.';

  if (score === null || score === undefined || !Number.isFinite(score)) {
    return {
      key: 'insufficient_data',
      label: 'Dados insuficientes',
      rangeLabel: 'Sem dados suficientes',
      internalNote: INTERNAL_CLASSIFICATION_NOTE,
      metricSource,
      metricDescription,
    };
  }

  const clamped = Math.max(0, Math.min(100, score));
  let band: Omit<PerformanceClassification, 'metricSource' | 'metricDescription'>;

  if (clamped >= 90) {
    band = PERFORMANCE_BANDS.very_high;
  } else if (clamped >= 75) {
    band = PERFORMANCE_BANDS.high;
  } else if (clamped >= 60) {
    band = PERFORMANCE_BANDS.intermediate;
  } else if (clamped >= 40) {
    band = PERFORMANCE_BANDS.developing;
  } else {
    band = PERFORMANCE_BANDS.initial;
  }

  return {
    ...band,
    metricSource,
    metricDescription,
  };
}

/**
 * Category-level strength nomenclature (only >= 75% counts as an observed strength).
 */
export function getCategoryStrengthClassification(
  percentage: number | null | undefined
): CategoryStrengthClassification {
  if (percentage === null || percentage === undefined || !Number.isFinite(percentage)) {
    return {
      key: 'insufficient_data',
      label: 'Dados insuficientes',
      rangeLabel: 'Sem questões avaliadas',
      isStrength: false,
    };
  }

  const clamped = Math.max(0, Math.min(100, percentage));

  if (clamped >= 90) {
    return {
      key: 'highlight',
      label: 'Destaque de desempenho neste teste',
      rangeLabel: '90% a 100%',
      isStrength: true,
    };
  }
  if (clamped >= 75) {
    return {
      key: 'observed_strength',
      label: 'Ponto forte observado neste teste',
      rangeLabel: '75% até menos de 90%',
      isStrength: true,
    };
  }
  if (clamped >= 60) {
    return {
      key: 'intermediate',
      label: 'Desempenho intermediário',
      rangeLabel: '60% até menos de 75%',
      isStrength: false,
    };
  }
  if (clamped >= 40) {
    return {
      key: 'developing',
      label: 'Desempenho em desenvolvimento',
      rangeLabel: '40% até menos de 60%',
      isStrength: false,
    };
  }
  return {
    key: 'initial',
    label: 'Desempenho inicial',
    rangeLabel: 'Abaixo de 40%',
    isStrength: false,
  };
}
