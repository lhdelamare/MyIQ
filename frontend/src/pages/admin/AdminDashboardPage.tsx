import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  HelpCircle,
  PlayCircle,
  ShoppingBag,
  TrendingUp,
  Users,
  Percent,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminLayout } from '@/components/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiRequest } from '@/lib/api';
import { formatBRL, formatDateTimeBR } from '@/lib/utils';

interface OverviewResponse {
  kpis: {
    totalUsers: number;
    testsStarted: number;
    testsCompleted: number;
    completionRate: number;
    paidOrders: number;
    totalRevenue: number;
    monthlyRevenue: number;
    conversionRate: number;
    activeQuestions: number;
  };
  chartData: Array<{
    day: string;
    tests: number;
    unlocked: number;
    revenue: number;
  }>;
  recentResults: Array<{
    id: string;
    score: number;
    level_label: string;
    is_unlocked: number;
    created_at: string;
    user_name: string | null;
    user_email: string | null;
  }>;
  recentPayments: Array<{
    id: string;
    result_id: string;
    billing_type: string;
    amount: number;
    status: string;
    customer_name: string;
    customer_email: string;
    is_demo: number;
    created_at: string;
  }>;
}

export function AdminDashboardPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<OverviewResponse>('/api/admin/overview')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const k = data?.kpis;

  return (
    <AdminLayout
      title="Dashboard Administrativo"
      description="Indicadores reais do SQLite sobre usuários, testes, conversão e receita."
    >
      {loading || !data || !k ? (
        <div className="flex justify-center py-20">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* All 9 Required Real SQLite KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                label: 'Usuários Cadastrados',
                value: String(k.totalUsers),
                sub: 'Total na base SQLite',
                icon: Users,
                tone: 'bg-slate-100 text-navy-900',
              },
              {
                label: 'Testes Iniciados',
                value: String(k.testsStarted),
                sub: 'Sessões iniciadas (incl. anônimas)',
                icon: PlayCircle,
                tone: 'bg-indigo-100 text-indigo-700',
              },
              {
                label: 'Testes Concluídos',
                value: String(k.testsCompleted),
                sub: `Taxa de conclusão: ${k.completionRate}%`,
                icon: CheckCircle2,
                tone: 'bg-violet-100 text-violet-700',
              },
              {
                label: 'Taxa de Conclusão',
                value: `${k.completionRate}%`,
                sub: `${k.testsCompleted} de ${k.testsStarted} iniciados`,
                icon: Percent,
                tone: 'bg-blue-100 text-blue-700',
              },
              {
                label: 'Relatórios Vendidos',
                value: String(k.paidOrders),
                sub: 'Pagamentos confirmados',
                icon: ShoppingBag,
                tone: 'bg-emerald-100 text-emerald-700',
              },
              {
                label: 'Receita Total',
                value: formatBRL(k.totalRevenue),
                sub: 'Acumulado histórico confirmado',
                icon: CreditCard,
                tone: 'bg-emerald-100 text-emerald-700',
              },
              {
                label: 'Receita Mensal',
                value: formatBRL(k.monthlyRevenue),
                sub: 'Mês calendário atual',
                icon: Calendar,
                tone: 'bg-violet-100 text-violet-700',
              },
              {
                label: 'Conversão em Compras',
                value: `${k.conversionRate}%`,
                sub: 'Testes concluídos → compras pagas',
                icon: TrendingUp,
                tone: 'bg-amber-100 text-amber-800',
              },
              {
                label: 'Perguntas Ativas',
                value: String(k.activeQuestions),
                sub: 'Disponíveis para novas sessões',
                icon: HelpCircle,
                tone: 'bg-slate-100 text-navy-900',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <Card key={card.label}>
                  <CardContent className="flex items-center justify-between p-5">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        {card.label}
                      </p>
                      <p className="mt-1.5 font-display text-2xl font-extrabold text-navy-900">
                        {card.value}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">{card.sub}</p>
                    </div>
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${card.tone}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Activity Chart */}
          <Card>
            <CardHeader>
              <CardTitle>Atividade nos Últimos 14 Dias</CardTitle>
              <CardDescription>
                Comparativo diário entre testes concluídos e relatórios adquiridos.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip />
                    <Bar
                      dataKey="tests"
                      name="Testes Concluídos"
                      fill="#0F172A"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="unlocked"
                      name="Relatórios Vendidos"
                      fill="#7C3AED"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* Recent tables */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">Resultados Recentes</CardTitle>
                  <CardDescription>Últimas avaliações concluídas</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/admin/results">Ver todos</Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.recentResults.length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhum resultado ainda.</p>
                ) : (
                  data.recentResults.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-navy-900">
                          {r.user_name || 'Visitante'} • {Number(r.score).toFixed(1)}/100
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {r.level_label} • {formatDateTimeBR(r.created_at)}
                        </p>
                      </div>
                      <Badge variant={r.is_unlocked ? 'success' : 'secondary'}>
                        {r.is_unlocked ? 'Premium' : 'Gratuito'}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">Pagamentos Recentes</CardTitle>
                  <CardDescription>Últimas cobranças registradas</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/admin/payments">Ver todos</Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.recentPayments.length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhum pagamento ainda.</p>
                ) : (
                  data.recentPayments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-navy-900">
                          {p.customer_name || p.customer_email} • {formatBRL(p.amount)}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {p.billing_type} {p.is_demo ? '(Demo)' : ''} •{' '}
                          {formatDateTimeBR(p.created_at)}
                        </p>
                      </div>
                      <Badge
                        variant={
                          p.status === 'paid'
                            ? 'success'
                            : p.status === 'pending'
                            ? 'warning'
                            : 'destructive'
                        }
                      >
                        {p.status}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
