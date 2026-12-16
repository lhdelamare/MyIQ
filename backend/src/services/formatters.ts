export const INSUFFICIENT_DATA_LABEL = 'Dados insuficientes';

/**
 * Rounds a number to at most 1 decimal place for presentation ONLY.
 * Never used for intermediate calculations.
 */
export function roundDisplay1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

/**
 * Formats a number in pt-BR with up to 1 decimal place (omitting ",0" for whole integers when trimZero is true).
 * Examples:
 * - 30.73593 -> "30,7"
 * - 33.333333 -> "33,3"
 * - 37.5 -> "37,5"
 * - 100.0 -> "100"
 * - 0 -> "0"
 */
export function formatNumberPtBr(value: number | null | undefined, maxDecimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return INSUFFICIENT_DATA_LABEL;
  }
  const factor = 10 ** maxDecimals;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(normalized);
}

/**
 * Formats a percentage in pt-BR with at most 1 decimal place.
 * Examples: 33.333333 -> "33,3%", 37.5 -> "37,5%", 100.0 -> "100%", null -> "Dados insuficientes"
 */
export function formatPercentPtBr(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return INSUFFICIENT_DATA_LABEL;
  }
  return `${formatNumberPtBr(value, 1)}%`;
}

/**
 * Formats a weighted score (0..100) in pt-BR with at most 1 decimal place.
 * Example: 30.73593 -> "30,7", 100 -> "100", null -> "Dados insuficientes"
 */
export function formatScorePtBr(value: number | null | undefined): string {
  return formatNumberPtBr(value, 1);
}

/**
 * Formats seconds in pt-BR with at most 1 decimal place.
 * Example: 1.9 -> "1,9 segundos", 1 -> "1 segundo", null -> "Dados insuficientes"
 */
export function formatSecondsPtBr(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return INSUFFICIENT_DATA_LABEL;
  }
  const rounded = roundDisplay1(value);
  const formatted = formatNumberPtBr(rounded, 1);
  return rounded === 1 ? `${formatted} segundo` : `${formatted} segundos`;
}

/**
 * Formats a difficulty weight in pt-BR with 2 fixed decimals (e.g. 1,00; 1,25; 1,50; 1,75; 2,00).
 */
export function formatWeightPtBr(value: number): string {
  if (!Number.isFinite(value)) return INSUFFICIENT_DATA_LABEL;
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Formats a duration in seconds as "Xmin YYs" (or "Dados insuficientes" if invalid).
 */
export function formatDurationPtBr(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return INSUFFICIENT_DATA_LABEL;
  }
  const safe = Math.round(seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}min ${String(secs).padStart(2, '0')}s`;
}

/**
 * Joins Portuguese labels cleanly: "A", "A e B", "A, B e C".
 */
export function joinLabelsPtBr(labels: string[]): string {
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} e ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')} e ${labels[labels.length - 1]}`;
}
