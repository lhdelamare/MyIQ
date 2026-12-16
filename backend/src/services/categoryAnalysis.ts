import { formatPercentPtBr, joinLabelsPtBr } from './formatters';
import {
  CategoryStrengthClassification,
  getCategoryStrengthClassification,
  PerformanceClassification,
} from './performanceClassification';

export type CategoryKey =
  | 'visual_matrix'
  | 'visual_sequence'
  | 'spatial_reasoning'
  | 'numerical_reasoning'
  | 'logical_reasoning';

export interface CategoryScoreItem {
  category: CategoryKey;
  label: string;
  total: number;
  answered: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  percentage: number | null;
  percentageFormatted: string;
  classification: PerformanceClassification;
  strengthClassification: CategoryStrengthClassification;
  // Backwards-compatible aliases
  bandKey: string;
  bandLabel: string;
  analysis: string;
  recommendation: string;
}

export interface CategoryHighlightItem {
  category: CategoryKey;
  label: string;
  total: number;
  correct: number;
  percentage: number;
  percentageFormatted: string;
  strengthLabel: string;
}

export interface CategoryStrengthsAnalysis {
  hasObservedStrengths: boolean;
  strengthsSectionTitle: string;
  allEqual: boolean;
  allZero: boolean;
  allPerfect: boolean;
  maxPercentage: number | null;
  minPercentage: number | null;
  spreadPoints: number | null; // max - min
  observedStrengths: {
    hasItems: boolean;
    title: string;
    categories: CategoryHighlightItem[];
    summary: string;
  };
  relativeStrengths: {
    tied: boolean;
    allEqual: boolean;
    percentage: number | null;
    percentageFormatted: string;
    categories: CategoryHighlightItem[];
    summary: string;
  };
  lowestCategories: {
    tied: boolean;
    allEqual: boolean;
    percentage: number | null;
    percentageFormatted: string;
    categories: CategoryHighlightItem[];
    summary: string;
  };
  developmentAreas: {
    hasItems: boolean;
    categories: CategoryHighlightItem[];
    summary: string;
  };
  missingCategories: Array<{ category: CategoryKey; label: string }>;
}

const EPSILON = 1e-9;

function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= EPSILON;
}

function toHighlight(c: CategoryScoreItem): CategoryHighlightItem {
  return {
    category: c.category,
    label: c.label,
    total: c.total,
    correct: c.correct,
    percentage: c.percentage as number,
    percentageFormatted: c.percentageFormatted,
    strengthLabel: c.strengthClassification.label,
  };
}

/**
 * Separates observed strengths (>= 75%), relative top performance, lowest categories,
 * and priority development areas without ever labeling low percentages as cognitive strengths.
 */
export function analyzeCategoryStrengths(
  categoryScores: CategoryScoreItem[]
): CategoryStrengthsAnalysis {
  const evaluated = categoryScores.filter((c) => c.total > 0 && c.percentage !== null);
  const missingCategories = categoryScores
    .filter((c) => c.total === 0 || c.percentage === null)
    .map((c) => ({ category: c.category, label: c.label }));

  if (evaluated.length === 0) {
    return {
      hasObservedStrengths: false,
      strengthsSectionTitle: 'Melhores desempenhos relativos',
      allEqual: false,
      allZero: false,
      allPerfect: false,
      maxPercentage: null,
      minPercentage: null,
      spreadPoints: null,
      observedStrengths: {
        hasItems: false,
        title: 'Melhores desempenhos relativos',
        categories: [],
        summary: 'Dados insuficientes: nenhuma categoria possui questões avaliadas nesta sessão.',
      },
      relativeStrengths: {
        tied: false,
        allEqual: false,
        percentage: null,
        percentageFormatted: 'Dados insuficientes',
        categories: [],
        summary: 'Dados insuficientes: nenhuma categoria possui questões avaliadas nesta sessão.',
      },
      lowestCategories: {
        tied: false,
        allEqual: false,
        percentage: null,
        percentageFormatted: 'Dados insuficientes',
        categories: [],
        summary: 'Dados insuficientes: nenhuma categoria possui questões avaliadas nesta sessão.',
      },
      developmentAreas: {
        hasItems: false,
        categories: [],
        summary: 'Dados insuficientes para priorizar categorias para prática.',
      },
      missingCategories,
    };
  }

  const maxPct = Math.max(...evaluated.map((c) => c.percentage as number));
  const minPct = Math.min(...evaluated.map((c) => c.percentage as number));
  const spreadPoints = maxPct - minPct;
  const allEqual = evaluated.length > 1 ? nearlyEqual(maxPct, minPct) : true;
  const allZero = nearlyEqual(maxPct, 0);
  const allPerfect = nearlyEqual(minPct, 100);

  // Observed strengths: STRICTLY >= 75%
  const observedStrengthItems = evaluated
    .filter((c) => (c.percentage as number) >= 75)
    .sort((a, b) => (b.percentage as number) - (a.percentage as number))
    .map(toHighlight);

  const hasObservedStrengths = observedStrengthItems.length > 0;
  const strengthsSectionTitle = hasObservedStrengths
    ? 'Pontos fortes observados'
    : 'Melhores desempenhos relativos';

  // Relative top categories (only meaningful when not all 0% and not all identical)
  const topCandidates = allZero
    ? []
    : evaluated.filter((c) => nearlyEqual(c.percentage as number, maxPct)).map(toHighlight);

  const lowestCandidates =
    allZero || allPerfect
      ? []
      : evaluated.filter((c) => nearlyEqual(c.percentage as number, minPct)).map(toHighlight);

  // Build observed strengths summary
  let observedSummary: string;
  if (allZero) {
    observedSummary =
      'Não foram observados pontos fortes nesta tentativa, pois todas as categorias avaliadas registraram 0% de acertos.';
  } else if (allPerfect) {
    observedSummary =
      'Todas as categorias avaliadas atingiram 100% de acertos neste teste, caracterizando destaque uniforme de desempenho nesta tentativa.';
  } else if (hasObservedStrengths) {
    if (allEqual) {
      observedSummary = `Todas as categorias avaliadas atingiram ${formatPercentPtBr(
        maxPct
      )} de acertos, apresentando desempenho uniforme em faixa de ponto forte neste teste.`;
    } else if (observedStrengthItems.length === 1) {
      const item = observedStrengthItems[0];
      observedSummary = `${item.label} atingiu ${item.percentageFormatted} de acertos (${item.strengthLabel.toLowerCase()}).`;
    } else {
      observedSummary = `As categorias com desempenho igual ou superior a 75% neste teste foram ${joinLabelsPtBr(
        observedStrengthItems.map((i) => `${i.label} (${i.percentageFormatted})`)
      )}.`;
    }
  } else {
    observedSummary =
      'Nenhuma categoria atingiu 75% de acertos nesta tentativa; portanto, não há pontos fortes observados segundo o critério interno deste teste.';
  }

  // Build relative top summary
  let relativeSummary: string;
  if (allZero) {
    relativeSummary =
      'Todas as categorias avaliadas registraram 0% de acertos nesta tentativa; não há diferença relativa para destacar uma categoria específica.';
  } else if (allEqual) {
    relativeSummary = `O desempenho observado foi uniforme entre todas as categorias avaliadas (${formatPercentPtBr(
      maxPct
    )}), sem destaque relativo isolado.`;
  } else if (topCandidates.length > 1) {
    const names = joinLabelsPtBr(topCandidates.map((c) => c.label));
    const topBand = getCategoryStrengthClassification(maxPct);
    relativeSummary = hasObservedStrengths
      ? `Houve empate no maior percentual de acertos entre ${names}, com ${formatPercentPtBr(
          maxPct
        )} (${topBand.label.toLowerCase()}).`
      : `Houve empate no maior percentual de acertos entre ${names}, com ${formatPercentPtBr(
          maxPct
        )}. Entretanto, esse aproveitamento permanece na faixa de ${topBand.label.toLowerCase()} neste teste.`;
  } else {
    const top = topCandidates[0];
    const topBand = getCategoryStrengthClassification(top.percentage);
    relativeSummary = hasObservedStrengths
      ? `${top.label} apresentou o maior percentual de acertos nesta tentativa, com ${top.percentageFormatted} (${topBand.label.toLowerCase()}).`
      : `${top.label} apresentou o maior percentual de acertos entre as categorias avaliadas nesta tentativa, com ${top.percentageFormatted}. Entretanto, seu aproveitamento permanece na faixa de ${topBand.label.toLowerCase()} deste teste.`;
  }

  // Build lowest categories summary
  let lowestSummary: string;
  if (allZero) {
    lowestSummary =
      'Todas as categorias avaliadas registraram 0% de acertos nesta tentativa, não havendo diferença entre elas para ranquear prioridades individuais.';
  } else if (allPerfect) {
    lowestSummary =
      'Todas as categorias avaliadas atingiram 100% de acertos nesta tentativa; não foram identificadas áreas com baixo aproveitamento neste teste.';
  } else if (allEqual) {
    lowestSummary = `Todas as categorias ficaram empatadas em ${formatPercentPtBr(
      minPct
    )}, indicando desempenho uniforme entre as áreas avaliadas.`;
  } else if (lowestCandidates.length > 1) {
    const names = joinLabelsPtBr(lowestCandidates.map((c) => c.label));
    lowestSummary = `Houve empate no menor aproveitamento observado entre ${names}, com ${formatPercentPtBr(
      minPct
    )} de acertos nesta tentativa.`;
  } else {
    const low = lowestCandidates[0];
    lowestSummary = `${low.label} apresentou o menor aproveitamento observado nesta tentativa, com ${low.percentageFormatted} de acertos.`;
  }

  // Priority development areas:
  // - If allPerfect (100%): NONE (never invent deficiencies!)
  // - If allZero (0%): do NOT rank based on nonexistent differences (leave empty and state general recommendation)
  // - Otherwise: categories below 75%, sorted by lowest percentage first, then larger question count first
  let developmentItems: CategoryHighlightItem[] = [];
  let developmentSummary: string;

  if (allPerfect) {
    developmentItems = [];
    developmentSummary =
      'Todas as categorias avaliadas atingiram 100% de acertos neste teste; não há áreas deficitárias identificadas nesta tentativa.';
  } else if (allZero) {
    developmentItems = [];
    developmentSummary =
      'Como todas as categorias registraram 0% de acertos, não é possível priorizar categorias individuais com base em diferenças entre elas.';
  } else if (allEqual) {
    if (maxPct >= 75) {
      developmentItems = [];
      developmentSummary = `Todas as categorias atingiram ${formatPercentPtBr(
        maxPct
      )} de forma uniforme, sem áreas abaixo de 75% nesta tentativa.`;
    } else {
      developmentItems = evaluated
        .sort((a, b) => b.total - a.total)
        .map(toHighlight);
      developmentSummary = `Como o desempenho foi uniforme (${formatPercentPtBr(
        maxPct
      )}) em todas as categorias, recomenda-se distribuir a prática de forma equilibrada entre os formatos avaliados.`;
    }
  } else {
    const below75 = evaluated
      .filter((c) => (c.percentage as number) < 75)
      .sort((a, b) => {
        const diff = (a.percentage as number) - (b.percentage as number);
        if (Math.abs(diff) > EPSILON) return diff;
        return b.total - a.total; // larger sample size breaks ties
      })
      .map(toHighlight);

    if (below75.length > 0) {
      developmentItems = below75;
      const topPriority = below75.slice(0, 2).map((i) => `${i.label} (${i.percentageFormatted})`);
      developmentSummary = `As categorias prioritárias para prática são ${joinLabelsPtBr(
        topPriority
      )}, que apresentaram menor percentual de acertos nesta tentativa.`;
    } else {
      // Every category is >= 75%, but not all 100%: point gently to the relatively lowest without calling it a deficiency
      developmentItems = lowestCandidates;
      developmentSummary = `Todas as categorias superaram 75% de acertos. Caso deseje continuar praticando por lazer, ${joinLabelsPtBr(
        lowestCandidates.map((c) => `${c.label} (${c.percentageFormatted})`)
      )} teve o menor percentual relativo nesta tentativa.`;
    }
  }

  return {
    hasObservedStrengths,
    strengthsSectionTitle,
    allEqual,
    allZero,
    allPerfect,
    maxPercentage: maxPct,
    minPercentage: minPct,
    spreadPoints,
    observedStrengths: {
      hasItems: hasObservedStrengths,
      title: strengthsSectionTitle,
      categories: observedStrengthItems,
      summary: observedSummary,
    },
    relativeStrengths: {
      tied: topCandidates.length > 1,
      allEqual,
      percentage: maxPct,
      percentageFormatted: formatPercentPtBr(maxPct),
      categories: topCandidates,
      summary: relativeSummary,
    },
    lowestCategories: {
      tied: lowestCandidates.length > 1,
      allEqual,
      percentage: minPct,
      percentageFormatted: formatPercentPtBr(minPct),
      categories: lowestCandidates,
      summary: lowestSummary,
    },
    developmentAreas: {
      hasItems: developmentItems.length > 0,
      categories: developmentItems,
      summary: developmentSummary,
    },
    missingCategories,
  };
}
