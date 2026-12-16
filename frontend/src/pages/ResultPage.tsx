import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  FileText,
  Gauge,
  Info,
  Lock,
  LogIn,
  ShieldCheck,
  Sparkles,
  Target,
  UserPlus,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { formatBRL, formatDuration, formatPercentBR, formatScoreBR } from '@/lib/utils';

interface BasicResultData {
  id: string;
  sessionId: string;
  requiresAuth: boolean;
  createdAt: string;
  scoringVersion?: string;
  totalQuestions: number;
  answeredQuestions?: number;
  correctCount?: number;
  incorrectCount?: number;
  unansweredCount?: number;
  accuracy?: number | null;
  accuracyFormatted?: string;
  answeredAccuracy?: number | null;
  answeredAccuracyFormatted?: string;
  completionRate?: number | null;
  completionRateFormatted?: string;
  durationSeconds: number;
  durationFormatted?: string;
  classification?: {
    key: string;
    label: string;
    rangeLabel: string;
    internalNote: string;
    metricDescription?: string;
  };
  levelLabel?: string;
  basicSummary?: string;
  attemptQuality?: {
    level: string;
    label: string;
    totalPoints: number;
    hasRelevantAlerts: boolean;
  } | null;
  disclaimer?: string;
  methodologicalLimitations?: string[];
  isUnlocked?: boolean;
  reportPrice?: number;
  reportOriginalPrice?: number;
  cognitiveScore?: number | null;
  cognitiveScoreFormatted?: string | null;
}

export function ResultPage() {
  const { id } = useParams<{ id: string }>();
  const { user, login, register } = useAuth();
  const [data, setData] = useState<BasicResultData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Post-test inline Auth Gate state
  const [authTab, setAuthTab] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const loadResult = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setError('');
    apiRequest<BasicResultData>(`/api/test/results/${id}`)
      .then(setData)
      .catch((err) => setError(err.message || 'Resultado não encontrado.'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    loadResult();
  }, [loadResult, user?.id]);

  const handleRegisterAndClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (name.trim().length < 2) {
      setAuthError('Informe seu nome completo (mínimo 2 caracteres).');
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setAuthError('Informe um endereço de e-mail válido.');
      return;
    }
    if (age && (Number(age) < 13 || Number(age) > 120)) {
      setAuthError('Informe uma idade válida entre 13 e 120 anos.');
      return;
    }
    if (password.length < 6) {
      setAuthError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password.length > 100) {
      setAuthError('A senha deve ter no máximo 100 caracteres.');
      return;
    }

    setAuthBusy(true);
    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        password,
        age: age ? Number(age) : null,
      });
      loadResult();
    } catch (err: any) {
      setAuthError(err.message || 'Não foi possível criar sua conta.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLoginAndClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setAuthError('Informe um endereço de e-mail válido.');
      return;
    }
    if (!password) {
      setAuthError('Informe sua senha.');
      return;
    }

    setAuthBusy(true);
    try {
      await login(email.trim(), password);
      loadResult();
    } catch (err: any) {
      setAuthError(err.message || 'E-mail ou senha incorretos.');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <Layout>
      <div className="container max-w-4xl py-8 sm:py-12">
        {loading && (
          <Card>
            <CardContent className="flex flex-col items-center py-20">
              <div className="h-9 w-9 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
              <p className="mt-4 text-sm text-slate-600">Carregando seu resultado...</p>
            </CardContent>
          </Card>
        )}

        {!loading && error && (
          <Card className="border-red-200 bg-red-50">
            <CardContent className="p-8 text-center">
              <p className="font-semibold text-red-700">{error}</p>
              <div className="mt-4 flex justify-center gap-3">
                <Button asChild>
                  <Link to="/login">Fazer login</Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link to="/test">Fazer uma nova avaliação</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!loading && !error && !data && (
          <Card>
            <CardContent className="p-8 text-center">
              <p className="font-semibold text-navy-900">
                Não foi possível carregar os dados deste resultado.
              </p>
              <div className="mt-4 flex justify-center gap-3">
                <Button onClick={loadResult}>Tentar novamente</Button>
                <Button variant="outline" asChild>
                  <Link to="/test">Fazer uma nova avaliação</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* POST-TEST STEP 1 & 2: AUTH GATE FOR ANONYMOUS SESSIONS */}
        {!loading && data && data.requiresAuth && (
          <div className="mx-auto max-w-xl space-y-6">
            <Card className="overflow-hidden border-navy-900 shadow-xl">
              <div className="hero-grid bg-navy-900 p-6 text-center text-white sm:p-8">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-violet-500/30 bg-violet-600/25 text-violet-300">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <Badge className="mt-4 bg-violet-600 text-white">Avaliação Concluída</Badge>
                <h1 className="mt-3 text-2xl font-extrabold sm:text-3xl">
                  Seu resultado básico está pronto!
                </h1>
                <p className="mt-2 text-sm text-slate-300">
                  Você respondeu{' '}
                  <strong className="text-white">
                    {data.answeredQuestions ?? data.totalQuestions} de {data.totalQuestions}
                  </strong>{' '}
                  perguntas em{' '}
                  <strong className="text-white">{formatDuration(data.durationSeconds)}</strong>.
                  Crie sua conta gratuita ou entre para vincular esta sessão com segurança e ver seu
                  resultado básico.
                </p>
              </div>

              <CardContent className="p-6 sm:p-8">
                {authError && (
                  <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                <Tabs
                  value={authTab}
                  onValueChange={(v: any) => {
                    setAuthTab(v);
                    setAuthError('');
                  }}
                >
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="register">Criar conta gratuita</TabsTrigger>
                    <TabsTrigger value="login">Já tenho conta</TabsTrigger>
                  </TabsList>

                  <TabsContent value="register">
                    <form onSubmit={handleRegisterAndClaim} noValidate className="space-y-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="post-name">Nome completo</Label>
                        <Input
                          id="post-name"
                          placeholder="Ex.: Mariana Silva"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          required
                        />
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label htmlFor="post-reg-email">E-mail</Label>
                          <Input
                            id="post-reg-email"
                            type="email"
                            placeholder="seu@email.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="post-age">Idade (opcional)</Label>
                          <Input
                            id="post-age"
                            type="number"
                            min={13}
                            max={120}
                            placeholder="Ex.: 28"
                            value={age}
                            onChange={(e) => setAge(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="post-reg-pass">Crie uma senha</Label>
                        <Input
                          id="post-reg-pass"
                          type="password"
                          placeholder="Mínimo 6 caracteres"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          minLength={6}
                          required
                        />
                      </div>

                      <Button type="submit" size="lg" className="w-full" disabled={authBusy}>
                        <UserPlus className="h-4 w-4" />
                        {authBusy
                          ? 'Vinculando sua avaliação...'
                          : 'Criar conta e ver meu resultado'}
                      </Button>
                    </form>
                  </TabsContent>

                  <TabsContent value="login">
                    <form onSubmit={handleLoginAndClaim} noValidate className="space-y-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="post-login-email">E-mail</Label>
                        <Input
                          id="post-login-email"
                          type="email"
                          placeholder="seu@email.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="post-login-pass">Senha</Label>
                        <Input
                          id="post-login-pass"
                          type="password"
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                      </div>

                      <Button type="submit" size="lg" className="w-full" disabled={authBusy}>
                        <LogIn className="h-4 w-4" />
                        {authBusy ? 'Entrando e vinculando...' : 'Entrar e ver meu resultado'}
                      </Button>
                    </form>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        )}

        {/* FREE BASIC RESULT + ADVANCED REPORT OFFER */}
        {!loading && data && !data.requiresAuth && (
          <div className="space-y-6">
            {/* Basic Result Hero Card */}
            <Card className="overflow-hidden border-navy-900 shadow-xl">
              <div className="hero-grid bg-navy-900 p-6 text-white sm:p-10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Badge className="bg-violet-600 text-white">
                    <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                    Resultado Básico Gratuito
                  </Badge>
                  <span className="text-xs text-slate-300">
                    {data.classification?.internalNote || 'Faixa interna de desempenho neste teste.'}
                  </span>
                </div>

                <div className="mt-6 grid items-center gap-6 md:grid-cols-12">
                  <div className="md:col-span-7">
                    <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                      Classificação Interna neste Teste (baseada na pontuação ponderada)
                    </p>
                    <h1 className="mt-1 text-2xl font-extrabold sm:text-4xl">
                      {data.classification?.label || data.levelLabel}
                    </h1>
                    <p className="mt-3 text-sm leading-relaxed text-slate-300">
                      {data.basicSummary}
                    </p>
                    {data.attemptQuality?.hasRelevantAlerts && (
                      <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-300" />
                        <span>
                          Qualidade da tentativa: <strong>{data.attemptQuality.label}</strong> (
                          {data.attemptQuality.totalPoints} pontos de alerta — não altera a pontuação).
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Required Free Basic Metrics: Acertos, Percentual, Tempo */}
                  <div className="grid grid-cols-3 gap-2.5 md:col-span-5">
                    <div className="rounded-2xl border border-slate-700 bg-navy-800/90 p-3.5 text-center">
                      <p className="text-[11px] text-slate-400">Acertos</p>
                      <p className="mt-1 font-display text-2xl font-extrabold text-white">
                        {data.correctCount ?? 0}
                        <span className="text-sm font-medium text-slate-400">
                          /{data.totalQuestions}
                        </span>
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-700 bg-navy-800/90 p-3.5 text-center">
                      <p className="text-[11px] text-slate-400">Percentual</p>
                      <p className="mt-1 font-display text-2xl font-extrabold text-violet-300">
                        {data.accuracyFormatted || formatPercentBR(data.accuracy)}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-700 bg-navy-800/90 p-3.5 text-center">
                      <p className="text-[11px] text-slate-400">Tempo</p>
                      <p className="mt-1 font-display text-base font-extrabold text-white sm:text-lg">
                        {data.durationFormatted || formatDuration(data.durationSeconds)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            {data.isUnlocked ? (
              <Card className="border-emerald-200 bg-emerald-50/70">
                <CardContent className="flex flex-col items-center justify-between gap-4 p-6 sm:flex-row">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="h-7 w-7 text-emerald-600" />
                    <div>
                      <h2 className="font-bold text-navy-900">Relatório Avançado Desbloqueado</h2>
                      <p className="text-sm text-slate-600">
                        Pontuação ponderada (
                        {data.cognitiveScoreFormatted || formatScoreBR(data.cognitiveScore)}/100),
                        gráficos Recharts das 5 categorias, análise por dificuldade, qualidade da
                        tentativa e PDF já estão disponíveis.
                      </p>
                    </div>
                  </div>
                  <Button size="lg" asChild>
                    <Link to={`/reports/${data.id}`}>
                      Abrir Relatório Completo
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Left: What's locked inside the Advanced Paid Report */}
                <div className="space-y-4 lg:col-span-7">
                  <Card>
                    <CardContent className="p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="text-base font-bold text-navy-900">
                          O que está bloqueado no Relatório Avançado
                        </h2>
                        <Badge variant="outline" className="gap-1">
                          <Lock className="h-3 w-3" /> Exclusivo
                        </Badge>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {[
                          {
                            icon: Target,
                            title: 'Pontuação Ponderada (0–100)',
                            desc: 'Cálculo com pesos progressivos (1.00 a 2.00) por nível de dificuldade.',
                          },
                          {
                            icon: BarChart3,
                            title: 'Radar & Gráficos (5 áreas)',
                            desc: 'Desempenho detalhado em matrizes, sequências, espacial, numérico e lógico.',
                          },
                          {
                            icon: Gauge,
                            title: 'Velocidade & Dificuldade',
                            desc: 'Acertos nos níveis 1 a 5, tempo médio por pergunta e ritmo de conclusão.',
                          },
                          {
                            icon: FileText,
                            title: 'Plano Prático + PDF',
                            desc: 'Pontos fortes observados, recomendações de exercícios e relatório em PDF.',
                          },
                        ].map((item) => {
                          const Icon = item.icon;
                          return (
                            <div
                              key={item.title}
                              className="rounded-xl border border-slate-200 bg-slate-50/80 p-4"
                            >
                              <div className="flex items-center gap-2 text-navy-900">
                                <Icon className="h-4 w-4 text-violet-600" />
                                <p className="text-xs font-bold">{item.title}</p>
                              </div>
                              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                                {item.desc}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-4 w-4 text-violet-600" />
                        Respondidas: <strong>{data.answeredQuestions}/{data.totalQuestions}</strong>
                      </span>
                      <span>
                        Erros: <strong>{data.incorrectCount ?? 0}</strong>
                      </span>
                      <span>
                        Em branco: <strong>{data.unansweredCount ?? 0}</strong>
                      </span>
                    </CardContent>
                  </Card>
                </div>

                {/* Right: Acquisition Offer */}
                <div className="lg:col-span-5">
                  <Card className="sticky top-20 border-2 border-violet-600 shadow-lg">
                    <CardContent className="p-6">
                      <Badge className="mb-3">Relatório Avançado</Badge>
                      <h2 className="text-xl font-extrabold text-navy-900">
                        Desbloqueie sua análise completa
                      </h2>

                      <div className="mt-4 flex items-baseline gap-2">
                        {(data.reportOriginalPrice || 0) > (data.reportPrice || 0) && (
                          <span className="text-sm text-slate-400 line-through">
                            {formatBRL(data.reportOriginalPrice || 59.9)}
                          </span>
                        )}
                        <span className="font-display text-3xl font-extrabold text-navy-900">
                          {formatBRL(data.reportPrice || 29.9)}
                        </span>
                        <span className="text-xs text-slate-500">pagamento único</span>
                      </div>

                      <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                        {[
                          'Pontuação cognitiva ponderada (0 a 100)',
                          'Gráfico radar e barras das 5 categorias',
                          'Desempenho detalhado por dificuldade (1 a 5)',
                          'Análise de velocidade e ritmo de resposta',
                          'Pontos fortes, áreas para praticar e exercícios',
                          'Conclusão personalizada + download em PDF',
                        ].map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>

                      <Button size="lg" className="mt-6 w-full" asChild>
                        <Link to={`/checkout/${data.id}`}>
                          Desbloquear Relatório Completo
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      </Button>

                      <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
                        <p className="flex items-center gap-1.5">
                          <ShieldCheck className="h-4 w-4 text-emerald-600" />
                          Checkout seguro via Asaas (PIX, Cartão ou Boleto)
                        </p>
                        <p className="flex items-center gap-1.5">
                          <FileText className="h-4 w-4 text-violet-600" />
                          PDF gerado na hora após confirmação
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            )}

            {/* Required Informative & Recreational Disclaimer */}
            <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
              <p>{data.disclaimer}</p>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
