import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Eye, Lock, RefreshCw, Unlock } from 'lucide-react';
import { AdminLayout } from '@/components/AdminLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiRequest } from '@/lib/api';
import {
  formatBRL,
  formatDateTimeBR,
  formatDuration,
  formatPercentBR,
  formatScoreBR,
  formatSecondsBR,
} from '@/lib/utils';

interface AdminResult {
  id: string;
  user_id: string | null;
  total_questions: number;
  correct_count: number;
  accuracy: number | null;
  accuracy_formatted?: string;
  score: number | null;
  score_formatted?: string;
  scoring_version?: string;
  attempt_quality_label?: string | null;
  previous_versions_count?: number;
  level_label: string;
  duration_seconds: number;
  is_unlocked: number;
  payment_status: string;
  created_at: string;
  user_name: string | null;
  user_email: string | null;
}

interface ResultDetail {
  id: string;
  createdAt: string;
  scoringVersion?: string;
  userName: string;
  userEmail: string;
  isUnlocked: boolean;
  report: {
    algorithmVersion?: string;
    classification: { label: string; rangeLabel: string };
    performanceClassification?: { label: string; rangeLabel: string };
    attemptQuality?: { label: string; totalPoints: number };
    previousVersions?: Array<{ algorithmVersion: string; archivedAt: string }>;
    metrics: {
      totalQuestions: number;
      correctAnswers: number;
      incorrectAnswers: number;
      unansweredQuestions: number;
      accuracy: number | null;
      cognitiveScore: number | null;
      weightedScore?: number | null;
      totalTimeSeconds: number | null;
      averageTimePerQuestionSeconds: number | null;
      completionRate: number | null;
    };
    categoryAnalysis: Array<{
      category: string;
      label: string;
      correct: number;
      total: number;
      percentage: number | null;
      percentageFormatted?: string;
      bandLabel: string;
    }>;
    difficultyAnalysis: {
      patternLabel?: string;
      levels: Array<{
        difficulty: number;
        correct: number;
        total: number;
        percentage: number | null;
        percentageFormatted?: string;
      }>;
    };
  };
  payment: {
    id: string;
    status: string;
    amount: number;
    billing_type: string;
    assas_payment_id: string;
    paid_at: string | null;
  } | null;
}

export function AdminResultsPage() {
  const [results, setResults] = useState<AdminResult[]>([]);
  const [filter, setFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [loading, setLoading] = useState(true);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<ResultDetail | null>(null);
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [recalcMsg, setRecalcMsg] = useState('');

  const load = () => {
    setLoading(true);
    apiRequest<{ results: AdminResult[] }>('/api/admin/results')
      .then((res) => setResults(res.results))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const openDetails = (id: string) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    setRecalcMsg('');
    apiRequest<{ result: ResultDetail }>(`/api/admin/results/${id}`)
      .then((res) => setDetail(res.result))
      .catch(() => {})
      .finally(() => setDetailLoading(false));
  };

  const handleRecalculate = async () => {
    if (!detail) return;
    setRecalcBusy(true);
    setRecalcMsg('');
    try {
      const res = await apiRequest<{ message: string }>(`/api/admin/results/${detail.id}/recalculate`, {
        method: 'POST',
      });
      setRecalcMsg(res.message);
      load();
      const refreshed = await apiRequest<{ result: ResultDetail }>(`/api/admin/results/${detail.id}`);
      setDetail(refreshed.result);
    } catch (err: any) {
      setRecalcMsg(err.message || 'Erro ao recalcular resultado.');
    } finally {
      setRecalcBusy(false);
    }
  };

  const toggleUnlock = async (r: AdminResult) => {
    await apiRequest(`/api/admin/results/${r.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isUnlocked: !r.is_unlocked }),
    });
    load();
  };

  const filtered = results.filter((r) => {
    if (filter === 'unlocked') return r.is_unlocked === 1;
    if (filter === 'locked') return r.is_unlocked === 0;
    return true;
  });

  return (
    <AdminLayout
      title="Resultados dos Testes"
      description="Consulte acertos, percentual, tempo de conclusão, status de pagamento e detalhes completos."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={filter === 'all' ? 'default' : 'outline'}
            onClick={() => setFilter('all')}
          >
            Todos ({results.length})
          </Button>
          <Button
            size="sm"
            variant={filter === 'unlocked' ? 'default' : 'outline'}
            onClick={() => setFilter('unlocked')}
          >
            Premium ({results.filter((r) => r.is_unlocked).length})
          </Button>
          <Button
            size="sm"
            variant={filter === 'locked' ? 'default' : 'outline'}
            onClick={() => setFilter('locked')}
          >
            Gratuitos ({results.filter((r) => !r.is_unlocked).length})
          </Button>
        </div>

        <Card>
          <CardContent className="p-0">
            {loading ? (
              <div className="flex justify-center py-14">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Nenhum resultado encontrado.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Usuário</TableHead>
                    <TableHead>Data do Teste</TableHead>
                    <TableHead>Acertos</TableHead>
                    <TableHead>Percentual</TableHead>
                    <TableHead>Tempo</TableHead>
                    <TableHead>Pagamento</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <p className="font-semibold text-navy-900">
                          {r.user_name || 'Visitante'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {r.user_email || `#${r.id.slice(0, 8)}`}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">{formatDateTimeBR(r.created_at)}</TableCell>
                      <TableCell className="font-semibold text-navy-900">
                        {r.correct_count}/{r.total_questions}
                      </TableCell>
                      <TableCell>
                        <span className="font-bold text-violet-700">
                          {r.accuracy_formatted || formatPercentBR(r.accuracy)}
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          Ponderada: {r.score_formatted || formatScoreBR(r.score)}/100 • v
                          {r.scoring_version || '3.0.0'}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">{formatDuration(r.duration_seconds)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            r.payment_status === 'paid' || r.is_unlocked
                              ? 'success'
                              : r.payment_status === 'pending'
                              ? 'warning'
                              : 'secondary'
                          }
                        >
                          {r.payment_status === 'paid' || r.is_unlocked
                            ? 'Pago'
                            : r.payment_status === 'pending'
                            ? 'Pendente'
                            : 'Gratuito'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => openDetails(r.id)}>
                            <Eye className="h-3.5 w-3.5" />
                            Detalhes
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => toggleUnlock(r)}>
                            {r.is_unlocked ? (
                              <>
                                <Lock className="h-3.5 w-3.5" />
                                Bloquear
                              </>
                            ) : (
                              <>
                                <Unlock className="h-3.5 w-3.5" />
                                Liberar
                              </>
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Result Details Modal */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Detalhes do Resultado</DialogTitle>
            <DialogDescription>
              Visão completa da pontuação ponderada, 5 categorias, dificuldades e pagamento.
            </DialogDescription>
          </DialogHeader>

          {detailLoading || !detail ? (
            <div className="flex justify-center py-12">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-navy-900 p-4 text-white">
                <div>
                  <p className="text-sm font-bold">{detail.userName}</p>
                  <p className="text-xs text-slate-300">
                    {detail.userEmail || 'Anônimo'} • {formatDateTimeBR(detail.createdAt)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-xl font-extrabold text-violet-300">
                    {formatScoreBR(
                      detail.report.metrics.weightedScore ?? detail.report.metrics.cognitiveScore
                    )}
                    /100
                  </p>
                  <p className="text-[11px] text-slate-300">
                    {(detail.report.performanceClassification || detail.report.classification).label}{' '}
                    • v{detail.report.algorithmVersion || detail.scoringVersion || '3.0.0'}
                  </p>
                </div>
              </div>

              {recalcMsg && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  {recalcMsg}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                <div className="rounded-lg border bg-slate-50 p-3">
                  <p className="text-slate-500">Acertos</p>
                  <p className="mt-0.5 font-bold text-navy-900">
                    {detail.report.metrics.correctAnswers}/{detail.report.metrics.totalQuestions} (
                    {formatPercentBR(detail.report.metrics.accuracy)})
                  </p>
                </div>
                <div className="rounded-lg border bg-slate-50 p-3">
                  <p className="text-slate-500">Erros / Branco</p>
                  <p className="mt-0.5 font-bold text-navy-900">
                    {detail.report.metrics.incorrectAnswers} /{' '}
                    {detail.report.metrics.unansweredQuestions}
                  </p>
                </div>
                <div className="rounded-lg border bg-slate-50 p-3">
                  <p className="text-slate-500">Tempo / Média</p>
                  <p className="mt-0.5 font-bold text-navy-900">
                    {formatDuration(detail.report.metrics.totalTimeSeconds)} (
                    {formatSecondsBR(detail.report.metrics.averageTimePerQuestionSeconds)})
                  </p>
                </div>
                <div className="rounded-lg border bg-slate-50 p-3">
                  <p className="text-slate-500">Qualidade / Pag.</p>
                  <p className="mt-0.5 font-bold text-navy-900">
                    {detail.report.attemptQuality?.label ||
                      (detail.payment
                        ? `${detail.payment.status} (${formatBRL(detail.payment.amount)})`
                        : 'Gratuito')}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase text-slate-500">5 Categorias</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {detail.report.categoryAnalysis.map((cat) => (
                    <div
                      key={cat.category}
                      className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-navy-900">{cat.label}</span>
                      <span className="font-bold text-violet-700">
                        {cat.percentageFormatted || formatPercentBR(cat.percentage)} ({cat.correct}/
                        {cat.total})
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap justify-between gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRecalculate}
                  disabled={recalcBusy}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${recalcBusy ? 'animate-spin' : ''}`} />
                  {recalcBusy ? 'Recalculando...' : 'Recalcular (preservar versão anterior)'}
                </Button>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <Link to={`/reports/${detail.id}`}>
                      <ExternalLink className="h-3.5 w-3.5" />
                      Abrir página do relatório
                    </Link>
                  </Button>
                  <Button size="sm" onClick={() => setDetailOpen(false)}>
                    Fechar
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
