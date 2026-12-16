import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export const INSUFFICIENT_DATA_LABEL = 'Dados insuficientes';

export function roundDisplay1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export function formatNumberBR(value: number | null | undefined, maxDecimals = 1): string {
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

export function formatPercentBR(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return INSUFFICIENT_DATA_LABEL;
  }
  return `${formatNumberBR(value, 1)}%`;
}

export function formatScoreBR(value: number | null | undefined): string {
  return formatNumberBR(value, 1);
}

export function formatSecondsBR(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return INSUFFICIENT_DATA_LABEL;
  }
  const rounded = roundDisplay1(value);
  const formatted = formatNumberBR(rounded, 1);
  return rounded === 1 ? `${formatted} segundo` : `${formatted} segundos`;
}

export function formatWeightBR(value: number): string {
  if (!Number.isFinite(value)) return INSUFFICIENT_DATA_LABEL;
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return INSUFFICIENT_DATA_LABEL;
  }
  const safe = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}min ${String(s).padStart(2, '0')}s`;
}

export function formatDateBR(dateStr: string): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateTimeBR(dateStr: string): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export type QuestionCategory =
  | 'visual_matrix'
  | 'visual_sequence'
  | 'spatial_reasoning'
  | 'numerical_reasoning'
  | 'logical_reasoning';

export type QuestionFormatType = 'text_text' | 'visual_text' | 'visual_visual';

export const CATEGORY_LIST: Array<{
  key: QuestionCategory;
  label: string;
  short: string;
  color: string;
}> = [
  { key: 'visual_matrix', label: 'Matrizes Visuais', short: 'Matrizes', color: '#7C3AED' },
  { key: 'visual_sequence', label: 'Sequências Visuais', short: 'Sequências', color: '#6366F1' },
  { key: 'spatial_reasoning', label: 'Raciocínio Espacial', short: 'Espacial', color: '#9333EA' },
  { key: 'numerical_reasoning', label: 'Raciocínio Numérico', short: 'Numérico', color: '#2563EB' },
  { key: 'logical_reasoning', label: 'Raciocínio Lógico', short: 'Lógico', color: '#0F172A' },
];

export const CATEGORY_META: Record<
  string,
  { label: string; short: string; color: string }
> = Object.fromEntries(CATEGORY_LIST.map((c) => [c.key, { label: c.label, short: c.short, color: c.color }]));

export const QUESTION_TYPE_META: Record<
  QuestionFormatType,
  { label: string; short: string; description: string }
> = {
  text_text: {
    label: 'Textual + Alternativas Textuais',
    short: 'Texto / Texto',
    description: 'Enunciado textual curto com 4 alternativas em texto.',
  },
  visual_text: {
    label: 'Visual + Alternativas Textuais',
    short: 'Visual / Texto',
    description: 'Imagem principal (PNG, JPEG, WebP ou SVG) com 4 alternativas em texto.',
  },
  visual_visual: {
    label: 'Visual + Alternativas Visuais',
    short: 'Visual / Visual',
    description: 'Imagem principal e 4 alternativas visuais (texto opcional).',
  },
};
