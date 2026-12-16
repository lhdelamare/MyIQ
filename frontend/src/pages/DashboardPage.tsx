import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Eye,
  FileBarChart2,
  Lock,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { apiRequest, getPdfDownloadUrl } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { formatDateTimeBR, formatDuration, formatPercentBR, formatScoreBR } from '@/lib/utils';

interface AttemptItem {
  id: string;
  sessionId: string;
  createdAt: string;
  totalQuestions: number;
  correctCount: number;
  accuracy: number | null;
  accuracyFormatted?: string;
  durationSeconds: number;
  levelLabel: string;
  attemptQualityLabel?: string | null;
  reportStatus: 'gratuito' | 'premium';
  paymentStatus: string;
  paidAt: string | null;
  isUnlocked: boolean;
  cognitiveScore: number | null;
  cognitiveScoreFormatted?: string | null;
}

interface DashboardData {
  userName: string;
  stats: {
    totalTests: number;
    unlockedReports: number;
    bestScore: number | null;
    latestLevel: string | null;
  };
  latestTest: AttemptItem | null;
  attempts: AttemptItem[];
}

export function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<DashboardData>('/api/reports/my')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const latest = data?.latestTest || null;

  return (
    <Layout>
      <div className="container max-w-5xl py-8 sm:py-12 space-y-8">
        {/* Top Greeting & New Test CTA */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <Badge className="mb-2">Área do Usuário</Badge>
            <h1 className="text-2xl font-extrabold text-navy-900 sm:text-3xl">
              Olá, {data?.userName || user?.name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Acompanhe seus testes realizados, resultados básicos, relatórios completos e downloads
              em PDF.
            </p>
          </div>
          <Button size="lg" asChild>
            <Link to="/test">
              <PlusCircle className="h-4 w-4" />
              Realizar Novo Teste
            </Link>
          </Button>
        </div>

        {loading ? (
          <Card>
            <CardContent className="flex justify-center py-16">
              <div className="h-9 w-9 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
            </CardContent>
          </Card>
        ) : !data || data.attempts.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
                <Sparkles className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-navy-900">
                Você ainda não realizou nenhum teste
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-slate-500">
                Inicie sua primeira avaliação de 40 perguntas nas 5 categorias de raciocínio lógico e
                visual.
              </p>
              <Button size="lg" className="mt-6" asChild>
                <Link to="/test">
                  Iniciar meu teste
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Highlighted Latest Test Card */}
            {latest && (
              <Card className="overflow-hidden border-navy-900 shadow-lg">
                <div className="hero-grid bg-navy-900 p-6 text-white sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                      Último Teste Realizado
                    </span>
                    <Badge
                      className={
                        latest.reportStatus === 'premium'
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                          : 'bg-slate-700 text-slate-200'
                      }
                    >
                      {latest.reportStatus === 'premium' ? (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Relatório Premium
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Lock className="h-3.5 w-3.5" />
                          Relatório Gratuito
                        </span>
                      )}
                    </Badge>
                  </div>

                  <div className="mt-4 grid gap-6 md:grid-cols-12 md:items-center">
                    <div className="md:col-span-7 space-y-2">
                      <h2 className="text-xl font-extrabold sm:text-2xl">{latest.levelLabel}</h2>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-violet-400" />
                          {formatDateTimeBR(latest.createdAt)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-violet-400" />
                          {formatDuration(latest.durationSeconds)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 md:col-span-5">
                      <div className="rounded-xl border border-slate-700 bg-navy-800/90 p-3.5 text-center">
                        <p className="text-[11px] text-slate-400">Acertos</p>
                        <p className="mt-0.5 font-display text-2xl font-extrabold text-white">
                          {latest.correctCount}
                          <span className="text-sm font-normal text-slate-400">
                            /{latest.totalQuestions}
                          </span>
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-700 bg-navy-800/90 p-3.5 text-center">
                        <p className="text-[11px] text-slate-400">
                          {latest.isUnlocked && latest.cognitiveScore !== null
                            ? 'Pont. Ponderada'
                            : 'Desempenho'}
                        </p>
                        <p className="mt-0.5 font-display text-2xl font-extrabold text-violet-300">
                          {latest.isUnlocked && latest.cognitiveScore !== null
                            ? `${latest.cognitiveScoreFormatted || formatScoreBR(latest.cognitiveScore)}/100`
                            : latest.accuracyFormatted || formatPercentBR(latest.accuracy)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-slate-800 pt-5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-slate-700 bg-navy-800 text-white hover:bg-navy-700 hover:text-white"
                      asChild
                    >
                      <Link to={`/result/${latest.id}`}>
                        <Eye className="h-4 w-4" />
                        Resultado Básico
                      </Link>
                    </Button>

                    {latest.reportStatus === 'premium' ? (
                      <>
                        <Button size="sm" asChild>
                          <Link to={`/reports/${latest.id}`}>
                            <FileBarChart2 className="h-4 w-4" />
                            Relatório Completo
                          </Link>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-violet-500/40 bg-violet-600/20 text-violet-100 hover:bg-violet-600/35 hover:text-white"
                          asChild
                        >
                          <a
                            href={getPdfDownloadUrl(latest.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Download className="h-4 w-4" />
                            Baixar PDF
                          </a>
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" asChild>
                        <Link to={`/checkout/${latest.id}`}>
                          <CreditCard className="h-4 w-4" />
                          Adquirir Relatório Completo
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            )}

            {/* Quick Totals */}
            <div className="grid gap-4 sm:grid-cols-3">
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Testes Realizados
                  </p>
                  <p className="mt-1.5 font-display text-2xl font-extrabold text-navy-900">
                    {data.stats.totalTests}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Relatórios Premium
                  </p>
                  <p className="mt-1.5 font-display text-2xl font-extrabold text-violet-700">
                    {data.stats.unlockedReports}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Melhor Pontuação Ponderada
                  </p>
                  <p className="mt-1.5 font-display text-2xl font-extrabold text-navy-900">
                    {data.stats.bestScore !== null ? `${formatScoreBR(data.stats.bestScore)}/100` : '—'}
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Complete History of Tests (independent result & payment status per test) */}
            <Card>
              <CardHeader>
                <CardTitle>Histórico de Testes</CardTitle>
                <CardDescription>
                  Cada avaliação possui seu próprio resultado e status independente de pagamento.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.attempts.map((att) => (
                  <div
                    key={att.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 transition-colors hover:border-violet-200 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-navy-900">{att.levelLabel}</span>
                        {att.reportStatus === 'premium' ? (
                          <Badge variant="success" className="gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Premium
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="gap-1">
                            <Lock className="h-3 w-3" />
                            Gratuito
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span>{formatDateTimeBR(att.createdAt)}</span>
                        <span>•</span>
                        <span>
                          <strong>
                            {att.correctCount}/{att.totalQuestions}
                          </strong>{' '}
                          acertos
                        </span>
                        <span>•</span>
                        <span>
                          Desempenho:{' '}
                          <strong>{att.accuracyFormatted || formatPercentBR(att.accuracy)}</strong>
                        </span>
                        {att.isUnlocked && att.cognitiveScore !== null && (
                          <>
                            <span>•</span>
                            <span className="text-violet-700 font-semibold">
                              Ponderada:{' '}
                              {att.cognitiveScoreFormatted || formatScoreBR(att.cognitiveScore)}/100
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" asChild>
                        <Link to={`/result/${att.id}`}>
                          <Eye className="h-3.5 w-3.5" />
                          Resultado Básico
                        </Link>
                      </Button>

                      {att.reportStatus === 'premium' ? (
                        <>
                          <Button size="sm" asChild>
                            <Link to={`/reports/${att.id}`}>
                              <FileBarChart2 className="h-3.5 w-3.5" />
                              Relatório Completo
                            </Link>
                          </Button>
                          <Button size="sm" variant="secondary" asChild>
                            <a
                              href={getPdfDownloadUrl(att.id)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Download className="h-3.5 w-3.5" />
                              PDF
                            </a>
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" asChild>
                          <Link to={`/checkout/${att.id}`}>
                            <CreditCard className="h-3.5 w-3.5" />
                            Adquirir Completo
                          </Link>
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </Layout>
  );
}
