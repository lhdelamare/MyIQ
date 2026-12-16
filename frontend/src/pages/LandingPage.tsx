import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Grid3X3,
  Hash,
  Info,
  Layers,
  Lock,
  MessageSquareCode,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { apiRequest } from '@/lib/api';
import { CATEGORY_META, formatBRL } from '@/lib/utils';

interface PublicConfig {
  siteName: string;
  reportPrice: number;
  reportOriginalPrice: number;
  testDurationMinutes: number;
  questionsPerTest: number;
  totalActiveQuestions: number;
  categoryCounts: Record<string, number>;
}

interface LandingSample {
  id: string;
  category: string;
  difficulty: number;
  questionType: string;
  questionText: string;
  questionImage: string | null;
  options: Array<{
    id: string;
    optionText: string;
    optionImage: string | null;
  }>;
}

const DIMENSIONS = [
  {
    key: 'visual_matrix',
    icon: Grid3X3,
    title: 'Matrizes Visuais',
    description: 'Identificação de regras combinadas em grades 3×3 e padrões geométricos.',
  },
  {
    key: 'visual_sequence',
    icon: Sparkles,
    title: 'Sequências Visuais',
    description: 'Leitura de ciclos gráficos, rotações e progressões visuais sucessivas.',
  },
  {
    key: 'spatial_reasoning',
    icon: Brain,
    title: 'Raciocínio Espacial',
    description: 'Transformações mentais, espelhamentos, dobras e visualização 3D.',
  },
  {
    key: 'numerical_reasoning',
    icon: Hash,
    title: 'Raciocínio Numérico',
    description: 'Progressões aritméticas, geométricas, diferenças e séries intercaladas.',
  },
  {
    key: 'logical_reasoning',
    icon: MessageSquareCode,
    title: 'Raciocínio Lógico',
    description: 'Dedução estruturada, silogismos, analogias e eliminação lógica.',
  },
];

const FAQS = [
  {
    q: 'Preciso fazer cadastro antes de começar o teste?',
    a: 'Não! Você clica em "Iniciar meu teste" e já começa imediatamente. Somente ao finalizar as 40 perguntas você cria sua conta gratuita ou entra para salvar sua sessão e visualizar o resultado.',
  },
  {
    q: 'Quantas perguntas tem o teste e qual a duração estimada?',
    a: 'A avaliação completa possui 40 perguntas distribuídas nas 5 habilidades cognitivas em dificuldade progressiva (níveis 1 a 5), com duração estimada e tempo máximo de 25 minutos.',
  },
  {
    q: 'E se minha página recarregar durante o teste?',
    a: 'Cada resposta é salva automaticamente no servidor. Se você atualizar a página, retoma exatamente de onde parou com o cronômetro sincronizado pelo backend.',
  },
  {
    q: 'Esta avaliação é um teste de QI cientificamente validado?',
    a: 'Não. O IQ Test é uma plataforma de avaliação de raciocínio lógico, padrões visuais e agilidade analítica voltada para autoconhecimento e desenvolvimento pessoal. Não possui caráter clínico ou diagnóstico.',
  },
  {
    q: 'Como funciona o acesso ao relatório avançado?',
    a: 'Após concluir o teste e acessar sua conta, você visualiza seu resultado básico gratuitamente. Para desbloquear o relatório avançado com pontuação exata, gráficos nas 5 dimensões, revisão explicada e PDF, realiza um pagamento único seguro via Asaas (PIX, Cartão ou Boleto).',
  },
];

export function LandingPage() {
  const [cfg, setCfg] = useState<PublicConfig>({
    siteName: 'IQ Test',
    reportPrice: 29.9,
    reportOriginalPrice: 59.9,
    testDurationMinutes: 25,
    questionsPerTest: 40,
    totalActiveQuestions: 40,
    categoryCounts: {
      visual_matrix: 12,
      visual_sequence: 8,
      spatial_reasoning: 8,
      numerical_reasoning: 6,
      logical_reasoning: 6,
    },
  });
  const [samples, setSamples] = useState<LandingSample[]>([]);

  useEffect(() => {
    apiRequest<PublicConfig>('/api/public/config')
      .then(setCfg)
      .catch(() => {});
    apiRequest<{ samples: LandingSample[] }>('/api/public/landing-samples')
      .then((res) => setSamples(res.samples || []))
      .catch(() => {});
  }, []);

  return (
    <Layout>
      {/* HERO SECTION */}
      <section className="hero-grid relative overflow-hidden bg-navy-900 text-white">
        <div className="container relative z-10 py-14 md:py-24">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <Badge className="border border-violet-500/30 bg-violet-500/15 px-3.5 py-1 text-violet-200">
                <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                Avaliação Cognitiva e Raciocínio Lógico
              </Badge>

              <h1 className="text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.4rem]">
                Descubra o potencial real das suas{' '}
                <span className="bg-gradient-to-r from-violet-400 to-indigo-300 bg-clip-text text-transparent">
                  habilidades cognitivas
                </span>
                .
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Avalie seu desempenho em matrizes visuais, sequências gráficas, raciocínio espacial,
                numérico e lógico com{' '}
                <strong className="text-white">{cfg.questionsPerTest} perguntas</strong> em
                dificuldade progressiva. Comece agora, sem cadastro prévio.
              </p>

              {/* Key trust pills */}
              <div className="grid max-w-lg grid-cols-3 gap-2.5 sm:gap-3">
                <div className="rounded-xl border border-slate-700/80 bg-navy-800/75 px-3.5 py-3">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Avaliação
                  </p>
                  <p className="mt-0.5 font-display text-lg font-extrabold text-white">
                    {cfg.questionsPerTest} perguntas
                  </p>
                </div>
                <div className="rounded-xl border border-slate-700/80 bg-navy-800/75 px-3.5 py-3">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Duração est.
                  </p>
                  <p className="mt-0.5 font-display text-lg font-extrabold text-white">
                    {cfg.testDurationMinutes} minutos
                  </p>
                </div>
                <div className="rounded-xl border border-slate-700/80 bg-navy-800/75 px-3.5 py-3">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Dimensões
                  </p>
                  <p className="mt-0.5 font-display text-lg font-extrabold text-violet-300">
                    5 áreas
                  </p>
                </div>
              </div>

              {/* Primary CTA */}
              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
                <Button
                  size="lg"
                  className="h-14 rounded-xl px-8 text-base shadow-lg shadow-violet-600/35"
                  asChild
                >
                  <Link to="/test">
                    Iniciar meu teste
                    <ArrowRight className="h-5 w-5" />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="h-14 border-slate-700 bg-navy-800/60 text-white hover:bg-navy-800 hover:text-white"
                  asChild
                >
                  <Link to="/login">Já fiz o teste • Entrar</Link>
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-violet-400" />
                  Sem cadastro para começar
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-violet-400" />
                  Progresso salvo automaticamente
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-violet-400" />
                  Relatório avançado + PDF
                </span>
              </div>
            </div>

            {/* Hero Visual Card — Quick Report Preview */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-slate-700/80 bg-navy-800/85 p-6 shadow-2xl backdrop-blur-sm">
                <div className="flex items-center justify-between border-b border-slate-700/70 pb-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                      Preview do Relatório Avançado
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-white">
                      Diagnóstico Cognitivo Completo
                    </p>
                  </div>
                  <Badge className="bg-violet-600 text-white">Exemplo</Badge>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-slate-700/60 bg-navy-900/90 p-4">
                    <p className="text-xs text-slate-400">Pont. Ponderada</p>
                    <p className="mt-1 font-display text-3xl font-extrabold text-white">86.4</p>
                    <p className="mt-1 text-[11px] font-medium text-violet-300">
                      Desempenho elevado (0–100)
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-700/60 bg-navy-900/90 p-4">
                    <p className="text-xs text-slate-400">Precisão Geral</p>
                    <p className="mt-1 font-display text-3xl font-extrabold text-violet-400">
                      85%
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">34 de 40 acertos</p>
                  </div>
                </div>

                <div className="mt-4 space-y-2.5">
                  {[
                    { name: 'Matrizes Visuais', pct: 92 },
                    { name: 'Sequências Visuais', pct: 88 },
                    { name: 'Raciocínio Espacial', pct: 75 },
                    { name: 'Raciocínio Numérico', pct: 83 },
                    { name: 'Raciocínio Lógico', pct: 83 },
                  ].map((item) => (
                    <div key={item.name} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-300">{item.name}</span>
                        <span className="font-semibold text-white">{item.pct}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-navy-950">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-400"
                          style={{ width: `${item.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-5 flex items-center justify-between rounded-xl border border-violet-500/25 bg-violet-600/15 px-4 py-3 text-xs text-violet-200">
                  <span className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-violet-400" />
                    Relatório avançado + PDF
                  </span>
                  <span className="font-bold text-white">{formatBRL(cfg.reportPrice)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* TRANSPARENCY NOTICE */}
      <section className="border-b border-slate-200 bg-white">
        <div className="container py-4">
          <div className="flex items-start gap-3 text-xs text-slate-600 sm:items-center sm:text-sm">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 sm:mt-0" />
            <p>
              <strong>Aviso de Transparência:</strong> Nossa avaliação mede habilidades de
              raciocínio lógico, reconhecimento de padrões e visão espacial para autoconhecimento e
              desenvolvimento pessoal.{' '}
              <strong>Não se trata de um teste de QI cientificamente validado</strong> nem de laudo
              clínico.
            </p>
          </div>
        </div>
      </section>

      {/* REAL VISUAL QUESTION EXAMPLES FROM SQLITE */}
      {samples.length > 0 && (
        <section className="py-16 md:py-20">
          <div className="container">
            <div className="mx-auto max-w-2xl text-center">
              <Badge className="mb-3">
                <Eye className="mr-1.5 h-3.5 w-3.5" />
                Exemplos de Perguntas Visuais
              </Badge>
              <h2 className="text-2xl font-extrabold text-navy-900 sm:text-4xl">
                Desafios gráficos claros, sem pegadinhas de texto
              </h2>
              <p className="mt-3 text-sm text-slate-600 sm:text-base">
                Veja amostras reais dos formatos visuais que você encontrará durante a avaliação.
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {samples.map((sample) => (
                <Card
                  key={sample.id}
                  className="overflow-hidden border-slate-200/90 transition-all hover:border-violet-300 hover:shadow-md"
                >
                  <CardContent className="flex h-full flex-col justify-between p-5 space-y-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="default">
                          {CATEGORY_META[sample.category]?.label || sample.category}
                        </Badge>
                        <span className="text-[11px] font-semibold text-slate-400">
                          Nível {sample.difficulty}/5
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-navy-900">{sample.questionText}</h3>
                      {sample.questionImage && (
                        <div className="flex h-44 items-center justify-center rounded-xl border border-slate-100 bg-slate-50 p-3">
                          <img
                            src={sample.questionImage}
                            alt={sample.questionText}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-1">
                      {sample.options.slice(0, 4).map((opt, idx) => (
                        <div
                          key={opt.id}
                          className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5"
                        >
                          <span className="text-[10px] font-bold text-slate-400">
                            {String.fromCharCode(65 + idx)}
                          </span>
                          {opt.optionImage ? (
                            <img
                              src={opt.optionImage}
                              alt=""
                              className="mt-1 h-10 w-10 object-contain"
                            />
                          ) : (
                            <span className="mt-1 text-[11px] font-semibold text-navy-800">
                              {opt.optionText}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="mt-8 text-center">
              <Button size="lg" asChild>
                <Link to="/test">
                  Iniciar meu teste agora
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* 5 COGNITIVE ABILITIES EVALUATED */}
      <section className="border-y border-slate-200 bg-white py-16 md:py-20">
        <div className="container">
          <div className="mx-auto max-w-2xl text-center">
            <Badge variant="navy" className="mb-3">
              <Layers className="mr-1.5 h-3.5 w-3.5" />
              5 Habilidades Avaliadas
            </Badge>
            <h2 className="text-2xl font-extrabold text-navy-900 sm:text-4xl">
              Mapeamento completo do seu raciocínio
            </h2>
            <p className="mt-3 text-sm text-slate-600 sm:text-base">
              As {cfg.questionsPerTest} questões equilibram cinco áreas complementares com
              progressão gradual de dificuldade (níveis 1 a 5).
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {DIMENSIONS.map((dim) => {
              const Icon = dim.icon;
              const qCount = cfg.categoryCounts?.[dim.key];
              return (
                <Card
                  key={dim.key}
                  className="border-slate-200/80 transition-all hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-md"
                >
                  <CardContent className="p-5">
                    <div className="mb-3.5 flex items-center justify-between">
                      <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                        <Icon className="h-5 w-5" />
                      </div>
                      {qCount ? (
                        <Badge variant="secondary" className="text-[11px]">
                          {qCount} questões
                        </Badge>
                      ) : null}
                    </div>
                    <h3 className="text-base font-bold text-navy-900">{dim.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{dim.description}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="py-16 md:py-20">
        <div className="container">
          <div className="mx-auto max-w-2xl text-center">
            <Badge className="mb-3">Como Funciona</Badge>
            <h2 className="text-2xl font-extrabold text-navy-900 sm:text-4xl">
              Jornada simples do início ao relatório em PDF
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-4">
            {[
              {
                step: '01',
                title: 'Inicie sem cadastro',
                desc: `Responda às ${cfg.questionsPerTest} perguntas em até ${cfg.testDurationMinutes} minutos com foco total e progresso salvo.`,
              },
              {
                step: '02',
                title: 'Vincule sua conta',
                desc: 'Ao finalizar, crie sua conta gratuita ou faça login para proteger e salvar seu resultado.',
              },
              {
                step: '03',
                title: 'Veja o resultado básico',
                desc: 'Descubra imediatamente sua faixa estimada, perfil geral e habilidade de maior destaque.',
              },
              {
                step: '04',
                title: 'Desbloqueie o avançado',
                desc: `Libere gráficos das 5 dimensões, desempenho por nível de dificuldade e PDF por ${formatBRL(cfg.reportPrice)}.`,
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
              >
                <span className="font-display text-3xl font-extrabold text-violet-200">
                  {item.step}
                </span>
                <h3 className="mt-3 text-base font-bold text-navy-900">{item.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ADVANCED REPORT PRICING + FAQ */}
      <section className="border-t border-slate-200 bg-white py-16 md:py-20">
        <div className="container">
          <div className="grid gap-10 lg:grid-cols-12">
            {/* Pricing Card */}
            <div className="lg:col-span-5">
              <Card className="overflow-hidden border-navy-900 bg-navy-900 text-white shadow-xl">
                <CardContent className="p-7 sm:p-8">
                  <Badge className="bg-violet-600 text-white">Relatório Avançado</Badge>
                  <h3 className="mt-4 text-2xl font-extrabold">
                    Análise completa do seu perfil cognitivo
                  </h3>
                  <p className="mt-2 text-xs text-slate-400">
                    O teste é gratuito. Você paga somente se quiser liberar o relatório completo.
                  </p>

                  <div className="mt-5 flex items-baseline gap-2.5">
                    {cfg.reportOriginalPrice > cfg.reportPrice && (
                      <span className="text-base text-slate-400 line-through">
                        {formatBRL(cfg.reportOriginalPrice)}
                      </span>
                    )}
                    <span className="font-display text-4xl font-extrabold text-white">
                      {formatBRL(cfg.reportPrice)}
                    </span>
                    <span className="text-xs text-slate-400">pagamento único</span>
                  </div>

                  <ul className="mt-6 space-y-3 text-sm text-slate-200">
                    {[
                      'Pontuação cognitiva ponderada (0 a 100) por dificuldade',
                      'Gráficos radar e barras nas 5 categorias avaliadas',
                      'Desempenho detalhado por nível de dificuldade (1 a 5)',
                      'Análise de velocidade, pontos fortes e exercícios',
                      'Relatório em PDF profissional pronto para download',
                      'Acesso permanente na sua área do usuário',
                    ].map((benefit) => (
                      <li key={benefit} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
                        <span>{benefit}</span>
                      </li>
                    ))}
                  </ul>

                  <Button size="lg" className="mt-8 w-full" asChild>
                    <Link to="/test">
                      Iniciar meu teste
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>

                  <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-400">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    Pagamento seguro via Asaas (PIX, Cartão ou Boleto)
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* FAQ */}
            <div className="lg:col-span-7">
              <h2 className="text-2xl font-extrabold text-navy-900 sm:text-3xl">
                Perguntas Frequentes
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Tire suas dúvidas sobre o teste, privacidade e relatório completo.
              </p>

              <div className="mt-6 space-y-3.5">
                {FAQS.map((faq) => (
                  <Card key={faq.q}>
                    <CardContent className="p-5">
                      <h3 className="text-sm font-bold text-navy-900 sm:text-base">{faq.q}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{faq.a}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FINAL CONVERSION CTA */}
      <section className="py-14">
        <div className="container">
          <div className="rounded-3xl bg-gradient-to-r from-navy-900 via-navy-800 to-violet-900 p-8 text-center text-white shadow-xl sm:p-12">
            <h2 className="text-2xl font-extrabold sm:text-3xl">
              Pronto para descobrir seu perfil cognitivo?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-slate-300 sm:text-base">
              São {cfg.questionsPerTest} perguntas progressivas com duração estimada de{' '}
              {cfg.testDurationMinutes} minutos. Inicie agora sem precisar criar conta antes.
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-3.5">
              <Button
                size="lg"
                className="h-14 w-full max-w-md rounded-xl bg-violet-600 px-10 text-lg font-extrabold text-white shadow-lg shadow-violet-950/40 hover:bg-violet-500"
                asChild
              >
                <Link to="/test">
                  Iniciar meu teste
                  <ArrowRight className="h-5 w-5" />
                </Link>
              </Button>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                <Lock className="h-3.5 w-3.5 text-violet-300" />
                Dados protegidos •{' '}
                <Link to="/terms" className="underline hover:text-white">
                  Termos
                </Link>{' '}
                e{' '}
                <Link to="/privacy" className="underline hover:text-white">
                  Privacidade
                </Link>
              </span>
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
}
