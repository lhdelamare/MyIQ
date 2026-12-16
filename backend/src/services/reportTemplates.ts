import { AttemptQualityResult } from './attemptQuality';
import { CategoryKey, CategoryStrengthsAnalysis } from './categoryAnalysis';
import { DifficultyAnalysisResult } from './difficultyAnalysis';
import {
  formatPercentPtBr,
  formatScorePtBr,
  joinLabelsPtBr,
} from './formatters';
import {
  PerformanceBandKey,
  PerformanceClassification,
} from './performanceClassification';
import { ResponseSpeedAnalysis } from './responseSpeed';

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  visual_matrix: 'Matrizes visuais',
  visual_sequence: 'Sequências visuais',
  spatial_reasoning: 'Raciocínio espacial',
  numerical_reasoning: 'Raciocínio numérico',
  logical_reasoning: 'Raciocínio lógico',
};

export const METHODOLOGICAL_LIMITATIONS: string[] = [
  'Esta avaliação possui caráter exclusivamente informativo e recreativo.',
  'A pontuação apresentada reflete apenas o desempenho observado no conjunto específico de questões desta sessão.',
  'As faixas de classificação (de inicial a muito elevado) são critérios internos da plataforma e não representam normas populacionais.',
  'Os alertas de qualidade da tentativa e as faixas de velocidade baseiam-se em regras heurísticas internas, não sendo medidas científicas de confiabilidade.',
  'O resultado não representa uma pontuação de QI cientificamente validada.',
  'O relatório não constitui diagnóstico clínico, exame ou avaliação psicológica sobre a inteligência geral do participante.',
];

export const REPORT_DISCLAIMER =
  'Nota metodológica: Esta avaliação possui caráter exclusivamente informativo e recreativo. A pontuação representa apenas o desempenho observado nas questões apresentadas, utilizando faixas de classificação internas e alertas de qualidade baseados em regras heurísticas. O resultado não representa uma pontuação de QI cientificamente validada nem constitui diagnóstico ou avaliação psicológica.';

export interface CategoryRecommendationTemplate {
  category: CategoryKey;
  label: string;
  topics: string[];
  summary: string;
}

export const CATEGORY_RECOMMENDATION_BANK: Record<
  CategoryKey,
  { topics: string[]; summary: string }
> = {
  visual_matrix: {
    topics: [
      'Identificação de regras horizontais e verticais',
      'Comparação de formas',
      'Alterações de preenchimento',
      'Contagem de elementos',
      'Combinação de padrões',
    ],
    summary:
      'Pratique grades 3×3 isolando uma regra por vez: identificação de regras horizontais e verticais, comparação de formas, alterações de preenchimento, contagem de elementos e combinação de padrões.',
  },
  visual_sequence: {
    topics: [
      'Alternância de figuras',
      'Rotação progressiva',
      'Mudanças de tamanho',
      'Sequências intercaladas',
    ],
    summary:
      'Exercite sequências visuais observando transformações quadro a quadro: alternância de figuras, rotação progressiva, mudanças de tamanho e sequências intercaladas.',
  },
  spatial_reasoning: {
    topics: [
      'Rotação mental',
      'Reflexão de figuras',
      'Planificação de cubos',
      'Visualização tridimensional',
    ],
    summary:
      'Treine manipulação visual com foco em rotação mental, reflexão de figuras, planificação de cubos e visualização tridimensional.',
  },
  numerical_reasoning: {
    topics: [
      'Progressões',
      'Diferenças numéricas',
      'Operações alternadas',
      'Sequências matemáticas',
    ],
    summary:
      'Pratique séries quantitativas explorando progressões, diferenças numéricas entre termos consecutivos, operações alternadas e sequências matemáticas.',
  },
  logical_reasoning: {
    topics: [
      'Analogias',
      'Dedução',
      'Regras condicionais',
      'Classificação de elementos',
      'Eliminação de alternativas',
    ],
    summary:
      'Resolva problemas dedutivos curtos trabalhando analogias, dedução, regras condicionais, classificação de elementos e eliminação de alternativas.',
  },
};

/**
 * Deterministic text analysis for an individual category based on its exact percentage,
 * sample size, and classification band (never contradicts actual numbers).
 */
export function buildCategoryAnalysisText(params: {
  category: CategoryKey;
  label: string;
  total: number;
  correct: number;
  percentage: number | null;
  bandKey: PerformanceBandKey;
}): string {
  const { category, label, total, correct, percentage, bandKey } = params;

  if (total <= 0 || percentage === null || bandKey === 'insufficient_data') {
    return `Dados insuficientes: não houve questões de ${label.toLowerCase()} apresentadas nesta sessão.`;
  }

  const pctStr = formatPercentPtBr(percentage);
  const sampleNote =
    total < 5
      ? ` (amostra reduzida de ${total} ${total === 1 ? 'questão' : 'questões'} nesta sessão)`
      : ` (${correct} de ${total} questões)`;
  const topicsList = CATEGORY_RECOMMENDATION_BANK[category].topics.slice(0, 3).join(', ').toLowerCase();

  switch (bandKey) {
    case 'initial':
      return `Em ${label.toLowerCase()}, o aproveitamento foi de ${pctStr}${sampleNote}, situando-se na faixa interna inicial deste teste. Exercícios introdutórios com foco em ${topicsList} podem ajudar a construir familiaridade com esse formato.`;
    case 'developing':
      return `Em ${label.toLowerCase()}, o aproveitamento foi de ${pctStr}${sampleNote}, na faixa interna em desenvolvimento. Praticar problemas com ${topicsList} tende a ampliar a consistência nesse tipo de desafio.`;
    case 'intermediate':
      return `Em ${label.toLowerCase()}, o aproveitamento foi de ${pctStr}${sampleNote}, na faixa interna intermediária deste teste. Exercícios envolvendo ${topicsList} podem ajudar a consolidar o desempenho nos níveis mais desafiadores.`;
    case 'high':
      return `Em ${label.toLowerCase()}, o aproveitamento atingiu ${pctStr}${sampleNote}, configurando um ponto forte observado neste teste, com boa consistência em tarefas de ${topicsList}.`;
    case 'very_high':
      return `Em ${label.toLowerCase()}, o aproveitamento alcançou ${pctStr}${sampleNote}, configurando um destaque de desempenho neste teste, com alta precisão nas questões avaliadas.`;
  }
}

export interface CombinedNarrativeInput {
  totalQuestions: number;
  answeredQuestions: number;
  correctAnswers: number;
  incorrectAnswers: number;
  unansweredQuestions: number;
  accuracy: number | null;
  answeredAccuracy: number | null;
  weightedScore: number | null;
  completionRate: number | null;
  classification: PerformanceClassification;
  responseSpeed: ResponseSpeedAnalysis;
  difficultyAnalysis: DifficultyAnalysisResult;
  categoryStrengths: CategoryStrengthsAnalysis;
  attemptQuality: AttemptQualityResult;
}

/**
 * Generates deterministic, multi-indicator summaries (basic + general) that combine:
 * weightedScore, accuracy, answered count, category spread, difficulty pattern,
 * response speed, and attempt quality alerts.
 */
export function buildCombinedSummaries(input: CombinedNarrativeInput): {
  basicSummary: string;
  generalSummary: string;
  conclusion: string;
} {
  const {
    totalQuestions,
    answeredQuestions,
    correctAnswers,
    unansweredQuestions,
    accuracy,
    weightedScore,
    completionRate,
    classification,
    responseSpeed,
    difficultyAnalysis,
    categoryStrengths,
    attemptQuality,
  } = input;

  if (totalQuestions <= 0 || accuracy === null || weightedScore === null) {
    const emptyText =
      'Dados insuficientes: não houve questões válidas registradas nesta tentativa para calcular a pontuação ou gerar uma interpretação.';
    return {
      basicSummary: emptyText,
      generalSummary: emptyText,
      conclusion:
        'Inicie uma nova avaliação com perguntas válidas para obter um resumo completo do desempenho.',
    };
  }

  const accStr = formatPercentPtBr(accuracy);
  const scoreStr = formatScorePtBr(weightedScore);
  const compStr = formatPercentPtBr(completionRate);

  const isLowScore = classification.key === 'initial' || classification.key === 'developing';
  const isHighScore = classification.key === 'high' || classification.key === 'very_high';
  const isIncomplete = unansweredQuestions > 0;
  const isShortSpeed = responseSpeed.key === 'exceptionally_short';
  const isProlongedSpeed = responseSpeed.key === 'longer' || responseSpeed.key === 'prolonged';
  const isModerateSpeed = responseSpeed.key === 'moderate';

  // --- 1. BASIC SUMMARY (concise, shown on free basic result screen) ---
  const basicParts: string[] = [
    `Você obteve ${correctAnswers} acertos em ${totalQuestions} questões (${accStr} de aproveitamento geral) nesta tentativa, ficando na faixa interna "${classification.label}".`,
  ];

  if (answeredQuestions === 0) {
    basicParts.push(
      'Nenhuma questão foi respondida nesta tentativa; por isso, não há base suficiente para analisar ritmo de resposta ou perfil por categoria.'
    );
  } else {
    if (isIncomplete) {
      basicParts.push(
        `A taxa de conclusão foi de ${compStr} (${unansweredQuestions} ${
          unansweredQuestions === 1 ? 'questão sem resposta' : 'questões sem resposta'
        }), o que impacta diretamente o resultado final.`
      );
    }
    if (isShortSpeed) {
      basicParts.push(
        `O tempo médio por pergunta respondida foi de ${responseSpeed.averageFormatted}, um ritmo excepcionalmente curto que recomenda cautela na interpretação.`
      );
    } else if (attemptQuality.hasRelevantAlerts) {
      basicParts.push(
        'Foram identificados alertas de qualidade na tentativa; recomenda-se interpretar este resultado com cautela.'
      );
    }
  }

  const basicSummary = basicParts.join(' ');

  // --- 2. GENERAL SUMMARY (full combined multi-indicator interpretation) ---
  const paragraphs: string[] = [];

  // Paragraph 1: Core quantitative overview (always exact & formatted pt-BR)
  paragraphs.push(
    `O participante obteve ${correctAnswers} acertos em ${totalQuestions} questões, correspondendo a ${accStr} de aproveitamento geral e uma pontuação ponderada de ${scoreStr} em uma escala interna de 0 a 100 (${classification.label.toLowerCase()}).`
  );

  // Paragraph 2: Completion & category overview
  if (answeredQuestions === 0) {
    paragraphs.push(
      'A avaliação foi concluída sem questões respondidas. Como perguntas deixadas em branco não geram pontos, o resultado reflete exclusivamente a ausência de respostas e não permite avaliar o desempenho nas categorias.'
    );
  } else {
    if (isIncomplete) {
      paragraphs.push(
        `A avaliação foi concluída com ${unansweredQuestions} ${
          unansweredQuestions === 1 ? 'questão não respondida' : 'questões não respondidas'
        } (taxa de conclusão de ${compStr}). A pontuação considera todas as perguntas apresentadas, incluindo aquelas deixadas em branco. Por esse motivo, os resultados devem ser interpretados considerando a taxa de conclusão.`
      );
    }

    if (categoryStrengths.allZero) {
      paragraphs.push(
        'Todas as categorias avaliadas apresentaram 0% de acertos nesta tentativa, não havendo diferenças entre elas para destacar pontos fortes ou prioridades individuais.'
      );
    } else if (categoryStrengths.allPerfect) {
      paragraphs.push(
        'Todas as categorias avaliadas registraram 100% de acertos nesta tentativa, demonstrando desempenho uniforme no topo da escala interna deste teste.'
      );
    } else if (categoryStrengths.allEqual && categoryStrengths.maxPercentage !== null) {
      paragraphs.push(
        `Os percentuais de acertos foram semelhantes entre as categorias avaliadas (${formatPercentPtBr(
          categoryStrengths.maxPercentage
        )} em todas). Não foram identificadas diferenças expressivas que permitam destacar uma categoria específica nesta tentativa.`
      );
    } else {
      const topCats = categoryStrengths.relativeStrengths.categories;
      const lowCats = categoryStrengths.lowestCategories.categories;
      if (topCats.length > 0 && lowCats.length > 0) {
        const topNames = joinLabelsPtBr(topCats.map((c) => c.label.toLowerCase()));
        const lowNames = joinLabelsPtBr(lowCats.map((c) => c.label.toLowerCase()));
        const topPct = categoryStrengths.relativeStrengths.percentageFormatted;
        const lowPct = categoryStrengths.lowestCategories.percentageFormatted;
        paragraphs.push(
          `O maior percentual de acertos foi observado em ${topNames}, com ${topPct}, enquanto ${lowNames} apresentou o menor aproveitamento (${lowPct}).`
        );
      }
    }
  }

  // Paragraph 3: Combined score + response speed interpretation
  if (answeredQuestions > 0) {
    if (isShortSpeed) {
      const speedPrefix = responseSpeed.isEstimated
        ? `A duração média estimada da sessão por pergunta respondida foi de apenas ${responseSpeed.averageFormatted}.`
        : `O tempo médio por pergunta respondida foi de apenas ${responseSpeed.averageFormatted}.`;
      if (isLowScore) {
        paragraphs.push(
          `${speedPrefix} O aproveitamento geral nesta tentativa ficou na faixa de ${classification.label.toLowerCase()}, e esse tempo excepcionalmente curto limita a interpretação dos resultados.`
        );
      } else {
        paragraphs.push(
          `${speedPrefix} Esse tempo excepcionalmente curto recomenda cautela na interpretação dos resultados, pois parte das questões pode ter sido respondida sem análise detalhada.`
        );
      }
    } else if (isHighScore && isModerateSpeed) {
      paragraphs.push(
        `O participante apresentou um aproveitamento elevado nas questões propostas, com um ritmo moderado de resolução (${responseSpeed.averageFormatted} em média) segundo os parâmetros internos da avaliação.`
      );
    } else if (isHighScore && isProlongedSpeed) {
      paragraphs.push(
        `O participante apresentou um aproveitamento elevado, utilizando mais tempo para concluir as questões (${responseSpeed.averageFormatted} em média). O resultado demonstra boa precisão neste conjunto de desafios, independentemente do ritmo de resolução.`
      );
    } else if (isLowScore && isProlongedSpeed) {
      paragraphs.push(
        `O aproveitamento observado ficou na faixa de ${classification.label.toLowerCase()}, mesmo com um tempo de resolução mais prolongado (${responseSpeed.averageFormatted} em média). Recomenda-se praticar os formatos de questões apresentados, sem estabelecer conclusões sobre a capacidade intelectual geral do participante.`
      );
    } else if (responseSpeed.key !== 'insufficient_data') {
      paragraphs.push(
        `${responseSpeed.sourceLabel}: ${responseSpeed.averageFormatted} (${responseSpeed.label.toLowerCase()}). ${responseSpeed.interpretation}`
      );
    }
  }

  // Paragraph 4: Difficulty pattern when atypical or noteworthy
  if (difficultyAnalysis.pattern === 'atypical_advanced_higher') {
    paragraphs.push(
      `Também foi observado um padrão atípico por dificuldade, com ${difficultyAnalysis.groups.advanced.accuracyFormatted} de acertos nas questões avançadas e ${difficultyAnalysis.groups.basic.accuracyFormatted} nas questões básicas.`
    );
  } else if (difficultyAnalysis.pattern === 'basic_higher' && answeredQuestions > 0) {
    paragraphs.push(
      `Na progressão de complexidade, o aproveitamento foi maior nas questões básicas (${difficultyAnalysis.groups.basic.accuracyFormatted}) do que nas avançadas (${difficultyAnalysis.groups.advanced.accuracyFormatted}).`
    );
  }

  // Paragraph 5: Attempt quality closing note
  if (attemptQuality.hasRelevantAlerts) {
    paragraphs.push(
      'Esses fatores limitam a interpretação desta tentativa. Recomenda-se realizar novamente a avaliação, reservando tempo suficiente para analisar cada questão com atenção.'
    );
  }

  const generalSummary = paragraphs.join('\n\n');

  // --- 3. CONCLUSION (coherent with quality alerts, score, speed, completion, and spread) ---
  let conclusion: string;
  if (answeredQuestions === 0) {
    conclusion =
      'Como nenhuma pergunta foi respondida, este relatório serve apenas como registro de sessão em branco. Realize uma nova tentativa respondendo às questões com calma para obter um mapeamento informativo das cinco categorias.';
  } else if (attemptQuality.hasRelevantAlerts) {
    conclusion = `Os indicadores desta tentativa (${attemptQuality.label.toLowerCase()}, com ${
      attemptQuality.totalPoints
    } pontos de alerta) limitam a leitura do perfil atual. Antes de focar em exercícios específicos, recomenda-se realizar novamente a avaliação com calma e atenção a todas as questões. Lembre-se de que o teste tem finalidade exclusivamente informativa e recreativa.`;
  } else if (categoryStrengths.allPerfect) {
    conclusion = `O participante concluiu a avaliação com 100% de acertos e pontuação ponderada de ${scoreStr}/100 dentro da escala interna deste teste. Não foram observadas áreas deficitárias neste conjunto de questões; caso deseje, é possível explorar desafios lógicos mais variados apenas por lazer, lembrando o caráter informativo e recreativo desta plataforma.`;
  } else if (isHighScore) {
    conclusion = `O resultado consolidado (${scoreStr}/100 na pontuação ponderada e ${accStr} de acertos) situa-se na faixa interna de ${classification.label.toLowerCase()}. Os indicadores por categoria e dificuldade servem como referência informativa e recreativa para orientar a prática eventual dos formatos menos familiares, sem caracterizar avaliação psicológica ou medição científica de QI.`;
  } else if (classification.key === 'intermediate') {
    conclusion = `O desempenho consolidado (${scoreStr}/100 na pontuação ponderada e ${accStr} de acertos) posicionou-se na faixa interna intermediária deste teste. Praticar de forma recreativa os formatos com menor aproveitamento observado pode aumentar a familiaridade com as regras avaliadas, sem promessas de ganhos cognitivos garantidos.`;
  } else {
    conclusion = `O desempenho consolidado (${scoreStr}/100 na pontuação ponderada e ${accStr} de acertos) posicionou-se na faixa interna de ${classification.label.toLowerCase()}. Encare este resultado apenas como um retrato inicial e informativo desta tentativa, utilizando as recomendações práticas acima para ganhar familiaridade com os tipos de questões apresentados.`;
  }

  return { basicSummary, generalSummary, conclusion };
}

export interface StructuredRecommendation {
  type: 'attempt_quality' | 'category';
  priority: number;
  category?: CategoryKey;
  label: string;
  percentage?: number | null;
  percentageFormatted?: string;
  topics: string[];
  recommendation: string;
}

/**
 * Generates proportional recommendations:
 * - When attemptQuality has relevant alerts (>= 3 pts), prioritizes retaking the test carefully FIRST.
 * - Never invents deficiencies when all categories are 100% or ranks nonexistent differences when all are 0%.
 * - Otherwise prioritizes lowest-scoring categories (tie-breaking by larger sample size).
 */
export function buildRecommendations(params: {
  attemptQuality: AttemptQualityResult;
  categoryStrengths: CategoryStrengthsAnalysis;
  answeredQuestions: number;
}): StructuredRecommendation[] {
  const { attemptQuality, categoryStrengths, answeredQuestions } = params;
  const list: StructuredRecommendation[] = [];
  let priority = 1;

  if (answeredQuestions === 0 || attemptQuality.hasRelevantAlerts) {
    list.push({
      type: 'attempt_quality',
      priority: priority++,
      label: 'Prioridade: Nova tentativa com atenção',
      topics: [
        'Leitura completa de cada enunciado e figura',
        'Reserva de tempo adequado por questão',
        'Conclusão integral das perguntas apresentadas',
      ],
      recommendation:
        'Foram identificados alertas relevantes que limitam a interpretação desta tentativa. Antes de seguir um plano detalhado por categoria, recomenda-se realizar novamente a avaliação com calma e atenção, reservando tempo suficiente para analisar cada alternativa.',
    });
  }

  if (answeredQuestions === 0 || categoryStrengths.allPerfect) {
    return list;
  }

  if (categoryStrengths.allZero) {
    list.push({
      type: 'attempt_quality',
      priority: priority++,
      label: 'Familiarização geral com os cinco formatos',
      topics: [
        'Matrizes e sequências visuais simples',
        'Rotações espaciais básicas',
        'Progressões numéricas diretas e dedução lógica',
      ],
      recommendation:
        'Como todas as categorias registraram 0% de acertos nesta tentativa, comece explorando exemplos introdutórios de cada formato com calma antes de priorizar uma categoria específica.',
    });
    return list;
  }

  // If quality alerts are high, keep category guidance compact (up to 2 lowest areas as secondary support);
  // otherwise include up to 3 priority categories from developmentAreas.
  const maxCategories = attemptQuality.hasRelevantAlerts ? 2 : 3;
  const targets = categoryStrengths.developmentAreas.categories.slice(0, maxCategories);

  for (const cat of targets) {
    const bank = CATEGORY_RECOMMENDATION_BANK[cat.category];
    list.push({
      type: 'category',
      priority: priority++,
      category: cat.category,
      label: cat.label,
      percentage: cat.percentage,
      percentageFormatted: cat.percentageFormatted,
      topics: bank.topics,
      recommendation: bank.summary,
    });
  }

  return list;
}
