import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  Download,
  Gauge,
  Info,
  Lightbulb,
  ShieldAlert,
  ShieldCheck,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Layout } from '@/components/Layout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ApiError, apiRequest, getPdfDownloadUrl } from '@/lib/api';
import {
  CATEGORY_META,
  formatDateBR,
  formatDuration,
  formatPercentBR,
  formatScoreBR,
  formatSecondsBR,
  formatWeightBR,
  INSUFFICIENT_DATA_LABEL,
  roundDisplay1,
} from '@/lib/utils';

interface CategoryScorePayload {
  category: string;
  label: string;
  correct: number;
  incorrect: number;
  unanswered: number;
  total: number;
  percentage: number | null;
  percentageFormatted?: string;
  bandKey: string;
  bandLabel: string;
  classification?: { key: string; label: string; rangeLabel: string; metricDescription?: string };
  strengthClassification?: { key: string; label: string; rangeLabel: string; isStrength: boolean };
  analysis: string;
  recommendation: string;
}

interface DifficultyLevelPayload {
  difficulty: number;
  weight: number;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  percentage: number | null;
  percentageFormatted?: string;
}

interface DifficultyGroupPayload {
  key: 'basic' | 'intermediate' | 'advanced';
  label: string;
  levels: number[];
  total: number;
  correct: number;
  accuracy: number | null;
  accuracyFormatted: string;
}

interface GeneratedReportPayload {
  algorithmVersion?: string;
  version: string;
  disclaimer: string;
  methodologicalLimitations?: string[];
  performanceClassification?: {
    key: string;
    label: string;
    rangeLabel: string;
    internalNote: string;
    metricDescription?: string;
  };
  classification: {
    key: string;
    label: string;
    rangeLabel: string;
    internalNote: string;
    metricDescription?: string;
  };
  summary?: { basic: string; general: string };
  basicSummary: string;
  generalSummary: string;
  accuracy?: number | null;
  accuracyFormatted?: string;
  answeredAccuracy?: number | null;
  answeredAccuracyFormatted?: string;
  errorRate?: number | null;
  errorRateFormatted?: string;
  weightedScore?: number | null;
  weightedScoreFormatted?: string;
  completionRate?: number | null;
  completionRateFormatted?: string;
  metrics: {
    totalQuestions: number;
    answeredQuestions?: number;
    correctAnswers: number;
    incorrectAnswers: number;
    unansweredQuestions: number;
    accuracy: number | null;
    answeredAccuracy?: number | null;
    errorRate?: number | null;
    cognitiveScore: number | null;
    weightedScore?: number | null;
    totalWeight: number;
    earnedWeight: number;
    totalTimeSeconds: number | null;
    averageTimePerQuestionSeconds: number | null;
    medianTimePerQuestionSeconds?: number | null;
    completionRate: number | null;
  };
  responseSpeedAnalysis?: {
    key: string;
    label: string;
    isEstimated: boolean;
    source: string;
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
  };
  attemptQuality?: {
    level: 'no_alerts' | 'attention_recommended' | 'interpret_with_caution';
    label: string;
    totalPoints: number;
    hasRelevantAlerts: boolean;
    alerts: Array<{ code: string; title: string; points: number; explanation: string }>;
    recommendations: string[];
    dataLimitations: string[];
    methodologicalNote: string;
  };
  categoryScores?: CategoryScorePayload[];
  categoryAnalysis: CategoryScorePayload[];
  difficultyAnalysis: {
    pattern?: string;
    patternLabel?: string;
    isAtypical?: boolean;
    canCompareBasicAndAdvanced?: boolean;
    groups?: {
      basic: DifficultyGroupPayload;
      intermediate: DifficultyGroupPayload;
      advanced: DifficultyGroupPayload;
    };
    difficultyGap?: number | null;
    difficultyGapFormatted?: string;
    summary: string;
    levels: DifficultyLevelPayload[];
  };
  timeAnalysis: {
    totalTimeSeconds: number | null;
    averageTimePerQuestionSeconds: number | null;
    medianTimePerQuestionSeconds?: number | null;
    completionRate: number | null;
    paceKey: string;
    paceLabel: string;
    isEstimated?: boolean;
    sourceLabel?: string;
    summary: string;
  };
  observedStrengths: {
    hasItems?: boolean;
    title?: string;
    categories: Array<{
      category: string;
      label: string;
      percentage: number;
      percentageFormatted?: string;
      strengthLabel?: string;
    }>;
    summary: string;
  };
  relativeStrengths?: {
    tied: boolean;
    allEqual: boolean;
    percentage: number | null;
    percentageFormatted?: string;
    categories: Array<{
      category: string;
      label: string;
      percentage: number;
      percentageFormatted?: string;
    }>;
    summary: string;
  };
  developmentAreas?: {
    hasItems: boolean;
    categories: Array<{
      category: string;
      label: string;
      percentage: number;
      percentageFormatted?: string;
    }>;
    summary: string;
  };
  areasToPractice: {
    tied: boolean;
    allEqual: boolean;
    percentage: number | null;
    categories: Array<{
      category: string;
      label: string;
      percentage: number;
      percentageFormatted?: string;
    }>;
    summary: string;
  };
  recommendations?: Array<{
    type: 'attempt_quality' | 'category';
    priority?: number;
    category?: string;
    label: string;
    percentage?: number | null;
    percentageFormatted?: string;
    topics?: string[];
    recommendation: string;
  }>;
  exerciseRecommendations: Array<{
    type?: 'attempt_quality' | 'category';
    category?: string;
    label: string;
    percentage?: number | null;
    percentageFormatted?: string;
    topics?: string[];
    recommendation: string;
  }>;
  conclusion: string;
}

interface FullReportResponse {
  id: string;
  sessionId: string;
  createdAt: string;
  participantName: string;
  participantEmail: string;
  scoringVersion: string;
  report: GeneratedReportPayload;
  reviewItems: Array<{
    index: number;
    category: string;
    difficulty: number;
    questionText: string;
    answered: boolean;
    isCorrect: boolean;
    responseTimeSeconds: number;
    explanation: string;
  }>;
}

export function FullReportPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [data, setData] = useState<FullReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    apiRequest<FullReportResponse>(`/api/reports/${id}`)
      .then(setData)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 402) {
          navigate(`/checkout/${id}`, { replace: true });
          return;
        }
        setError(err.message || 'Erro ao carregar relatório.');
      })
      .finally(() => setLoading(false));
  }, [id, navigate]);

  const report = data?.report;
  const m = report?.metrics;
  const classification = report?.performanceClassification || report?.classification;
  const weightedScoreVal =
    report?.weightedScore !== undefined ? report.weightedScore : m?.cognitiveScore ?? null;
  const weightedScoreStr =
    report?.weightedScoreFormatted || formatScoreBR(weightedScoreVal);
  const accuracyVal = report?.accuracy !== undefined ? report.accuracy : m?.accuracy ?? null;
  const accuracyStr = report?.accuracyFormatted || formatPercentBR(accuracyVal);
  const answeredAccuracyVal =
    report?.answeredAccuracy !== undefined
      ? report.answeredAccuracy
      : m?.answeredAccuracy ?? null;
  const answeredAccuracyStr =
    report?.answeredAccuracyFormatted || formatPercentBR(answeredAccuracyVal);
  const completionVal =
    report?.completionRate !== undefined ? report.completionRate : m?.completionRate ?? null;
  const completionStr = report?.completionRateFormatted || formatPercentBR(completionVal);

  const answeredCount = m
    ? m.answeredQuestions !== undefined
      ? m.answeredQuestions
      : m.totalQuestions - m.unansweredQuestions
    : 0;

  const categories = report?.categoryScores || report?.categoryAnalysis || [];
  const chartCategoryData = categories.map((c) => ({
    ...c,
    chartValue: c.percentage !== null ? roundDisplay1(c.percentage) : 0,
    percentageFormatted: c.percentageFormatted || formatPercentBR(c.percentage),
    displayBandLabel:
      c.strengthClassification?.label || c.classification?.label || c.bandLabel,
  }));

  const diffLevels = (report?.difficultyAnalysis?.levels || []).map((l) => ({
    ...l,
    chartValue: l.percentage !== null ? roundDisplay1(l.percentage) : 0,
    percentageFormatted: l.percentageFormatted || formatPercentBR(l.percentage),
  }));

  const speed = report?.responseSpeedAnalysis;
  const quality = report?.attemptQuality;

  const hasObservedStrengths = Boolean(
    report?.observedStrengths?.categories && report.observedStrengths.categories.length > 0
  );
  const strengthsTitle = hasObservedStrengths
    ? 'Pontos Fortes Observados'
    : 'Melhores Desempenhos Relativos';
  const strengthsItems = hasObservedStrengths
    ? report?.observedStrengths?.categories || []
    : report?.relativeStrengths?.categories || [];
  const strengthsSummary = hasObservedStrengths
    ? report?.observedStrengths?.summary || ''
    : report?.relativeStrengths?.summary || report?.observedStrengths?.summary || '';

  const devItems =
    report?.developmentAreas?.categories || report?.areasToPractice?.categories || [];
  const devSummary =
    report?.developmentAreas?.summary || report?.areasToPractice?.summary || '';

  const recommendations = report?.recommendations || report?.exerciseRecommendations || [];
  const summaryParagraphs = (report?.summary?.general || report?.generalSummary || '')
    .split('\n\n')
    .filter(Boolean);

  return (
    <Layout>
      <div className="container max-w-5xl py-8 sm:py-12 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/dashboard">
              <ArrowLeft className="h-4 w-4" />
              Voltar para Minha Área
            </Link>
          </Button>
          {data && (
            <Button asChild>
              <a
                href={getPdfDownloadUrl(data.id)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Download className="h-4 w-4" />
                Baixar Relatório em PDF
              </a>
            </Button>
          )}
        </div>

        {loading && (
          <Card>
            <CardContent className="flex justify-center py-20">
              <div className="h-9 w-9 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
            </CardContent>
          </Card>
        )}

        {!loading && error && (
          <Card className="border-red-200 bg-red-50">
            <CardContent className="p-8 text-center">
              <p className="font-semibold text-red-700">{error}</p>
              <Button className="mt-4" asChild>
                <Link to="/dashboard">Ir para Minha Área</Link>
              </Button>
            </CardContent>
          </Card>
        )}

        {!loading && data && report && m && classification && (
          <>
            {/* Executive Header: Weighted Score (0-100) + Internal Classification */}
            <Card className="overflow-hidden border-navy-900 shadow-xl">
              <div className="hero-grid bg-navy-900 p-6 text-white sm:p-10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="bg-violet-600 text-white">Relatório Avançado IQ Test</Badge>
                    <Badge className="bg-slate-800 text-slate-200 border border-slate-700">
                      Algoritmo v{report.algorithmVersion || data.scoringVersion}
                    </Badge>
                  </div>
                  <span className="text-xs text-slate-300">
                    {data.participantName} • {formatDateBR(data.createdAt)} •{' '}
                    <Clock className="inline h-3.5 w-3.5 text-violet-400" />{' '}
                    {speed?.totalSessionFormatted || formatDuration(m.totalTimeSeconds)}
                  </span>
                </div>

                <div className="mt-6 grid gap-6 lg:grid-cols-12 lg:items-start">
                  <div className="lg:col-span-7">
                    <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                      Classificação interna da pontuação ponderada ({classification.rangeLabel})
                    </p>
                    <h1 className="mt-1 text-2xl font-extrabold sm:text-4xl">
                      {classification.label}
                    </h1>
                    <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-300">
                      {summaryParagraphs.map((paragraph, idx) => (
                        <p key={idx}>{paragraph}</p>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 lg:col-span-5">
                    <div className="rounded-2xl border border-slate-700 bg-navy-800/90 p-4 text-center">
                      <p className="text-[11px] text-slate-400">Pont. Ponderada</p>
                      <p className="mt-1 font-display text-2xl font-extrabold text-white sm:text-3xl">
                        {weightedScoreStr}
                      </p>
                      <p className="mt-0.5 text-[10px] text-violet-300">escala 0 a 100</p>
                    </div>
                    <div className="rounded-2xl border border-slate-700 bg-navy-800/90 p-4 text-center">
                      <p className="text-[11px] text-slate-400">Aproveitamento</p>
                      <p className="mt-1 font-display text-2xl font-extrabold text-emerald-400 sm:text-3xl">
                        {accuracyStr}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {m.correctAnswers}/{m.totalQuestions} acertos
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-700 bg-navy-800/90 p-4 text-center">
                      <p className="text-[11px] text-slate-400">Conclusão</p>
                      <p className="mt-1 font-display text-2xl font-extrabold text-violet-300 sm:text-3xl">
                        {completionStr}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {m.unansweredQuestions} em branco
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            {/* Attempt Quality Indicator Card */}
            {quality && (
              <Card
                className={
                  quality.level === 'interpret_with_caution'
                    ? 'border-red-200 bg-red-50/70'
                    : quality.level === 'attention_recommended'
                    ? 'border-amber-200 bg-amber-50/70'
                    : 'border-emerald-200 bg-emerald-50/60'
                }
              >
                <CardContent className="p-5 sm:p-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {quality.level === 'no_alerts' ? (
                        <ShieldCheck className="h-5 w-5 text-emerald-600" />
                      ) : quality.level === 'attention_recommended' ? (
                        <AlertTriangle className="h-5 w-5 text-amber-600" />
                      ) : (
                        <ShieldAlert className="h-5 w-5 text-red-600" />
                      )}
                      <h2 className="text-base font-bold text-navy-900">
                        Indicador de Qualidade da Tentativa: {quality.label}
                      </h2>
                    </div>
                    <Badge
                      variant={
                        quality.level === 'no_alerts'
                          ? 'success'
                          : quality.level === 'attention_recommended'
                          ? 'warning'
                          : 'destructive'
                      }
                    >
                      {quality.totalPoints}{' '}
                      {quality.totalPoints === 1 ? 'ponto de alerta' : 'pontos de alerta'}
                    </Badge>
                  </div>

                  {quality.alerts.length > 0 && (
                    <ul className="space-y-1.5 text-sm text-navy-800">
                      {quality.alerts.map((al) => (
                        <li key={al.code} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-navy-700" />
                          <span>
                            <strong>
                              {al.title} (+{al.points}):
                            </strong>{' '}
                            {al.explanation}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {quality.dataLimitations.length > 0 && (
                    <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3 text-xs text-slate-600 space-y-1">
                      <p className="font-semibold text-navy-900">Limitações dos dados disponíveis:</p>
                      {quality.dataLimitations.map((lim, i) => (
                        <p key={i}>• {lim}</p>
                      ))}
                    </div>
                  )}

                  <p className="text-xs text-slate-600">{quality.methodologicalNote}</p>
                </CardContent>
              </Card>
            )}

            {/* Detailed General Stats Row */}
            <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">Respondidas</p>
                  <p className="mt-1 text-lg font-extrabold text-navy-900">
                    {answeredCount}/{m.totalQuestions}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">Acertos / Erros</p>
                  <p className="mt-1 text-lg font-extrabold text-navy-900">
                    {m.correctAnswers}{' '}
                    <span className="text-sm font-normal text-slate-400">
                      / {m.incorrectAnswers}
                    </span>
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">Precisão respondidas</p>
                  <p className="mt-1 text-lg font-extrabold text-navy-900">
                    {answeredAccuracyStr}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">Tempo total</p>
                  <p className="mt-1 text-lg font-extrabold text-navy-900">
                    {speed?.totalSessionFormatted || formatDuration(m.totalTimeSeconds)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">
                    {speed?.isEstimated ? 'Média (estimativa)' : 'Tempo médio / resp.'}
                  </p>
                  <p className="mt-1 text-lg font-extrabold text-navy-900">
                    {speed?.averageFormatted ||
                      formatSecondsBR(m.averageTimePerQuestionSeconds)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">Tempo mediano</p>
                  <p className="mt-1 text-lg font-extrabold text-navy-900">
                    {speed?.medianFormatted ||
                      formatSecondsBR(m.medianTimePerQuestionSeconds ?? null)}
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Charts Row 1: Radar (5 categories) + Horizontal Bars (5 categories) */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Gráfico Radar das 5 Categorias</CardTitle>
                  <CardDescription>
                    Percentual de acertos observado em cada categoria (classificação individual por
                    categoria).
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <RadarChart data={chartCategoryData}>
                        <PolarGrid stroke="#E2E8F0" />
                        <PolarAngleAxis
                          dataKey="label"
                          tick={{ fill: '#334155', fontSize: 11 }}
                        />
                        <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                        <Tooltip
                          formatter={(_val: any, _name: any, item: any) => [
                            item?.payload?.percentageFormatted || INSUFFICIENT_DATA_LABEL,
                            'Acertos',
                          ]}
                        />
                        <Radar
                          name="Aproveitamento"
                          dataKey="chartValue"
                          stroke="#7C3AED"
                          fill="#7C3AED"
                          fillOpacity={0.3}
                          strokeWidth={2.5}
                        />
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Desempenho por Categoria (%)</CardTitle>
                  <CardDescription>
                    Comparativo direto entre as cinco habilidades avaliadas (valores idênticos às
                    tabelas e ao PDF).
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={chartCategoryData}
                        layout="vertical"
                        margin={{ left: 10, right: 16 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                        <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                        <YAxis
                          type="category"
                          dataKey="label"
                          width={135}
                          tick={{ fontSize: 11.5, fill: '#0F172A' }}
                        />
                        <Tooltip
                          formatter={(_val: any, _name: any, item: any) => [
                            item?.payload?.percentageFormatted || INSUFFICIENT_DATA_LABEL,
                            'Acertos',
                          ]}
                        />
                        <Bar dataKey="chartValue" fill="#7C3AED" radius={[0, 8, 8, 0]} barSize={22} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Difficulty Breakdown Chart + Speed Analysis */}
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>Desempenho por Nível de Dificuldade (1 a 5)</CardTitle>
                    {report.difficultyAnalysis.patternLabel && (
                      <Badge variant={report.difficultyAnalysis.isAtypical ? 'warning' : 'secondary'}>
                        {report.difficultyAnalysis.patternLabel}
                      </Badge>
                    )}
                  </div>
                  <CardDescription>{report.difficultyAnalysis.summary}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Grouped difficulty summary (Basic / Intermediate / Advanced) */}
                  {report.difficultyAnalysis.groups && (
                    <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
                      {[
                        report.difficultyAnalysis.groups.basic,
                        report.difficultyAnalysis.groups.intermediate,
                        report.difficultyAnalysis.groups.advanced,
                      ].map((grp) => (
                        <div
                          key={grp.key}
                          className="rounded-xl border border-slate-200 bg-slate-50/80 p-3"
                        >
                          <p className="text-[11px] font-semibold text-slate-500">{grp.label}</p>
                          <p className="mt-1 text-base font-extrabold text-navy-900">
                            {grp.accuracyFormatted}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {grp.correct}/{grp.total} acertos
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={diffLevels}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                          dataKey="difficulty"
                          tickFormatter={(d) => `Nível ${d}`}
                          tick={{ fontSize: 11, fill: '#475569' }}
                        />
                        <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                        <Tooltip
                          formatter={(_val: any, _name: any, item: any) => [
                            item?.payload?.percentageFormatted || INSUFFICIENT_DATA_LABEL,
                            'Acertos',
                          ]}
                          labelFormatter={(d) => `Dificuldade ${d}`}
                        />
                        <Bar dataKey="chartValue" fill="#0F172A" radius={[6, 6, 0, 0]} barSize={32} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="grid grid-cols-5 gap-2 text-center text-xs">
                    {diffLevels.map((l) => (
                      <div key={l.difficulty} className="rounded-lg bg-slate-50 p-2 border border-slate-100">
                        <p className="font-bold text-navy-900">N{l.difficulty}</p>
                        <p className="text-[11px] font-semibold text-violet-700">
                          {l.percentageFormatted}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {l.correct}/{l.total}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          peso {formatWeightBR(l.weight)}
                        </p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Gauge className="h-5 w-5 text-violet-600" />
                    Análise de Velocidade
                  </CardTitle>
                  <CardDescription>
                    {speed?.sourceLabel ||
                      report.timeAnalysis.sourceLabel ||
                      'Faixas internas heurísticas (não interferem na pontuação).'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Badge
                    variant={
                      speed?.key === 'exceptionally_short'
                        ? 'destructive'
                        : speed?.key === 'accelerated'
                        ? 'warning'
                        : 'default'
                    }
                    className="px-3 py-1"
                  >
                    {speed?.label || report.timeAnalysis.paceLabel}
                  </Badge>
                  <p className="text-sm leading-relaxed text-slate-700">
                    {speed?.interpretation || report.timeAnalysis.summary}
                  </p>
                  <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-xs text-slate-600 border border-slate-100">
                    <div className="flex justify-between">
                      <span>Tempo total da sessão</span>
                      <strong className="text-navy-900">
                        {speed?.totalSessionFormatted ||
                          formatDuration(report.timeAnalysis.totalTimeSeconds)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>
                        {speed?.isEstimated
                          ? 'Média estimada / respondida'
                          : 'Média por pergunta respondida'}
                      </span>
                      <strong className="text-navy-900">
                        {speed?.averageFormatted ||
                          formatSecondsBR(report.timeAnalysis.averageTimePerQuestionSeconds)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Mediana por pergunta</span>
                      <strong className="text-navy-900">
                        {speed?.medianFormatted ||
                          formatSecondsBR(report.timeAnalysis.medianTimePerQuestionSeconds ?? null)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Taxa de conclusão</span>
                      <strong className="text-navy-900">{completionStr}</strong>
                    </div>
                  </div>
                  {speed?.dataLimitation && (
                    <p className="text-[11px] leading-relaxed text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                      {speed.dataLimitation}
                    </p>
                  )}
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    {speed?.heuristicNote ||
                      'As faixas de velocidade são heurísticas internas e não alteram a pontuação ponderada.'}
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Individual Analysis per Category */}
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-extrabold text-navy-900">
                  Análise Individual por Categoria
                </h2>
                <p className="text-xs text-slate-500">
                  Classificação individual baseada no percentual de acertos da respectiva categoria.
                  Somente categorias com 75% ou mais configuram ponto forte observado neste teste.
                </p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {chartCategoryData.map((cat) => (
                  <Card key={cat.category}>
                    <CardContent className="p-6 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-bold text-navy-900">{cat.label}</h3>
                        <Badge
                          variant={
                            cat.percentage === null
                              ? 'secondary'
                              : cat.percentage >= 75
                              ? 'success'
                              : cat.percentage >= 60
                              ? 'default'
                              : 'warning'
                          }
                        >
                          {cat.percentageFormatted} • {cat.displayBandLabel}
                        </Badge>
                      </div>
                      <p className="text-xs font-medium text-slate-500">
                        {cat.correct} acertos • {cat.incorrect} erros • {cat.unanswered} em branco
                        (total: {cat.total})
                      </p>
                      <p className="text-sm leading-relaxed text-slate-700">{cat.analysis}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>

            {/* Observed Strengths (>= 75%) OR Relative Top Performance & Priority Development Areas */}
            <div className="grid gap-6 md:grid-cols-2">
              <Card className={hasObservedStrengths ? 'border-emerald-200/80' : 'border-slate-200'}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Award
                      className={`h-5 w-5 ${
                        hasObservedStrengths ? 'text-emerald-600' : 'text-slate-600'
                      }`}
                    />
                    {strengthsTitle}
                  </CardTitle>
                  {!hasObservedStrengths && (
                    <CardDescription>
                      Nenhuma categoria atingiu 75% de acertos para ser classificada como ponto
                      forte observado.
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  {strengthsItems.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {strengthsItems.map((c) => (
                        <Badge
                          key={c.category}
                          variant={hasObservedStrengths ? 'success' : 'secondary'}
                        >
                          {c.label} ({c.percentageFormatted || formatPercentBR(c.percentage)})
                        </Badge>
                      ))}
                    </div>
                  )}
                  <p className="text-sm leading-relaxed text-slate-700">{strengthsSummary}</p>
                </CardContent>
              </Card>

              <Card className="border-violet-200/80">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <TrendingUp className="h-5 w-5 text-violet-600" />
                    Áreas Prioritárias para Prática
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {devItems.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {devItems.map((c) => (
                        <Badge key={c.category} variant="default">
                          {c.label} ({c.percentageFormatted || formatPercentBR(c.percentage)})
                        </Badge>
                      ))}
                    </div>
                  )}
                  <p className="text-sm leading-relaxed text-slate-700">{devSummary}</p>
                </CardContent>
              </Card>
            </div>

            {/* Exercise Recommendations & Conclusion */}
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Lightbulb className="h-5 w-5 text-violet-600" />
                    Recomendações Práticas
                  </CardTitle>
                  <CardDescription>
                    Sugestões proporcionais ao desempenho e à qualidade desta tentativa.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {recommendations.length === 0 ? (
                    <p className="text-sm text-slate-600">
                      Todas as categorias avaliadas atingiram 100% de acertos nesta tentativa; não
                      foram identificadas áreas prioritárias de revisão.
                    </p>
                  ) : (
                    recommendations.map((rec, idx) => (
                      <div
                        key={rec.category || `rec-${idx}`}
                        className={`rounded-xl border p-4 text-sm ${
                          rec.type === 'attempt_quality'
                            ? 'border-amber-200 bg-amber-50/70'
                            : 'border-violet-100 bg-violet-50/60'
                        }`}
                      >
                        <p className="font-bold text-navy-900">
                          {rec.label}{' '}
                          {rec.percentage !== undefined && rec.percentage !== null && (
                            <span className="font-normal text-xs text-slate-500">
                              ({rec.percentageFormatted || formatPercentBR(rec.percentage)} neste
                              teste)
                            </span>
                          )}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-700">
                          {rec.recommendation}
                        </p>
                        {rec.topics && rec.topics.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {rec.topics.map((t) => (
                              <span
                                key={t}
                                className="rounded-md bg-white/80 px-2 py-0.5 text-[11px] text-slate-600 border border-slate-200/70"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card className="lg:col-span-5 bg-navy-900 text-white border-navy-900">
                <CardHeader>
                  <CardTitle className="text-base text-white">Conclusão da Avaliação</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm leading-relaxed text-slate-300">{report.conclusion}</p>
                  <Button className="w-full" asChild>
                    <a
                      href={getPdfDownloadUrl(data.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Download className="h-4 w-4" />
                      Baixar Relatório em PDF
                    </a>
                  </Button>
                </CardContent>
              </Card>
            </div>

            {/* Question-by-question review from immutable snapshots */}
            {data.reviewItems.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Target className="h-5 w-5 text-violet-600" />
                    Revisão das Questões ({data.reviewItems.length})
                  </CardTitle>
                  <CardDescription>
                    Resumo congelado da sua sessão com a explicação de cada questão.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {data.reviewItems.map((item) => (
                    <div
                      key={item.index}
                      className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                    >
                      {item.isCorrect ? (
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                      ) : (
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
                      )}
                      <div className="space-y-0.5 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-navy-900">#{item.index}</span>
                          <Badge variant="outline" className="text-[11px]">
                            {CATEGORY_META[item.category]?.short || item.category}
                          </Badge>
                          <Badge variant="secondary" className="text-[11px]">
                            Nível {item.difficulty}
                          </Badge>
                          <span className="text-xs text-slate-500">
                            {item.isCorrect
                              ? 'Acertou'
                              : item.answered
                              ? 'Errou'
                              : 'Sem resposta'}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-navy-800">{item.questionText}</p>
                        {item.explanation && (
                          <p className="text-xs leading-relaxed text-slate-600">
                            {item.explanation}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Complete Methodological Limitations */}
            <div className="rounded-2xl border border-violet-200 bg-violet-50/60 p-5 text-xs leading-relaxed text-navy-800 space-y-2">
              <div className="flex items-center gap-2 font-bold text-navy-900">
                <Info className="h-4 w-4 shrink-0 text-violet-700" />
                <span>Limitações Metodológicas e Nota Informativa</span>
              </div>
              {report.methodologicalLimitations && report.methodologicalLimitations.length > 0 ? (
                <ul className="space-y-1 pl-6 list-disc text-slate-700">
                  {report.methodologicalLimitations.map((lim, i) => (
                    <li key={i}>{lim}</li>
                  ))}
                </ul>
              ) : (
                <p>{report.disclaimer}</p>
              )}
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
