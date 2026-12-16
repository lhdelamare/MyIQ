import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  Play,
  SkipForward,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { QuestionCardView, RenderableQuestion } from '@/components/QuestionCardView';
import { ApiError, apiRequest } from '@/lib/api';

interface SessionQuestion extends RenderableQuestion {
  id: string;
}

interface SavedAnswer {
  selectedOptionId: string | null;
  responseTimeSeconds: number;
}

interface SessionResponse {
  active?: boolean;
  expiredCompleted?: boolean;
  resultId?: string;
  sessionId?: string;
  startedAt?: string;
  expiresAt?: string;
  serverNow?: string;
  remainingSeconds?: number;
  durationMinutes?: number;
  totalQuestions?: number;
  questions?: SessionQuestion[];
  savedAnswers?: Record<string, SavedAnswer>;
}

const INDEX_STORAGE_PREFIX = 'cogniva_test_idx_';

export function TestPage() {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<'loading' | 'intro' | 'starting' | 'running' | 'submitting'>(
    'loading'
  );
  const [sessionId, setSessionId] = useState<string>('');
  const [questions, setQuestions] = useState<SessionQuestion[]>([]);
  const [durationMinutes, setDurationMinutes] = useState(25);
  const [questionsCount, setQuestionsCount] = useState(40);
  const [error, setError] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, SavedAnswer>>({});
  const [skippedIds, setSkippedIds] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);

  // Server-authoritative deadline tracking (compensates for any client clock skew)
  const effectiveDeadlineMsRef = useRef<number>(Date.now() + 25 * 60 * 1000);
  const questionEnteredAtRef = useRef<number>(Date.now());
  const accumulatedTimesRef = useRef<Record<string, number>>({});
  const submittedRef = useRef(false);

  const hydrateRunningSession = useCallback(
    (data: SessionResponse) => {
      if (!data.sessionId || !data.questions || data.questions.length === 0) return;

      const serverNowMs = data.serverNow ? new Date(data.serverNow).getTime() : Date.now();
      const expiresMs = data.expiresAt
        ? new Date(data.expiresAt).getTime()
        : serverNowMs + (data.remainingSeconds ?? 1500) * 1000;
      const remainingMs = Math.max(0, expiresMs - serverNowMs);

      effectiveDeadlineMsRef.current = Date.now() + remainingMs;
      setSecondsLeft(Math.ceil(remainingMs / 1000));
      setSessionId(data.sessionId);
      setQuestions(data.questions);
      setDurationMinutes(data.durationMinutes || 25);

      const restoredAnswers = data.savedAnswers || {};
      setAnswers(restoredAnswers);

      // Restore accumulated per-question times & skipped markers
      const restoredTimes: Record<string, number> = {};
      const restoredSkipped: Record<string, boolean> = {};
      for (const [qId, ans] of Object.entries(restoredAnswers)) {
        restoredTimes[qId] = ans.responseTimeSeconds || 0;
        if (ans.selectedOptionId === null) {
          restoredSkipped[qId] = true;
        }
      }
      accumulatedTimesRef.current = restoredTimes;
      setSkippedIds(restoredSkipped);

      // Restore last question index for this session on page refresh, or jump to first unanswered
      const savedIdxRaw = sessionStorage.getItem(`${INDEX_STORAGE_PREFIX}${data.sessionId}`);
      let targetIdx = 0;
      if (savedIdxRaw !== null) {
        const parsed = parseInt(savedIdxRaw, 10);
        if (!Number.isNaN(parsed) && parsed >= 0 && parsed < data.questions.length) {
          targetIdx = parsed;
        }
      } else {
        const firstUnanswered = data.questions.findIndex(
          (q) => !restoredAnswers[q.id]?.selectedOptionId
        );
        targetIdx = firstUnanswered >= 0 ? firstUnanswered : 0;
      }

      setCurrentIdx(targetIdx);
      questionEnteredAtRef.current = Date.now();
      submittedRef.current = false;
      setPhase('running');
    },
    []
  );

  // On mount: check for an active session to restore progress seamlessly after reload
  useEffect(() => {
    let cancelled = false;

    Promise.all([
      apiRequest<{ testDurationMinutes: number; questionsPerTest: number }>('/api/public/config').catch(
        () => ({ testDurationMinutes: 25, questionsPerTest: 40 })
      ),
      apiRequest<SessionResponse>('/api/test/sessions/active').catch(
        (): SessionResponse => ({ active: false })
      ),
    ]).then(([cfg, activeData]) => {
      if (cancelled) return;
      setDurationMinutes(cfg.testDurationMinutes);
      setQuestionsCount(cfg.questionsPerTest);
      setSecondsLeft(cfg.testDurationMinutes * 60);

      if (activeData.expiredCompleted && activeData.resultId) {
        navigate(`/result/${activeData.resultId}`, { replace: true });
        return;
      }

      if (activeData.active && activeData.sessionId) {
        hydrateRunningSession(activeData);
        return;
      }

      setPhase('intro');
    });

    return () => {
      cancelled = true;
    };
  }, [hydrateRunningSession, navigate]);

  // Persist current question index across page reloads
  useEffect(() => {
    if (sessionId && phase === 'running') {
      sessionStorage.setItem(`${INDEX_STORAGE_PREFIX}${sessionId}`, String(currentIdx));
    }
  }, [currentIdx, phase, sessionId]);

  const flushQuestionElapsed = useCallback((questionId: string): number => {
    const deltaSec = Math.max(0, Math.round((Date.now() - questionEnteredAtRef.current) / 1000));
    const total = (accumulatedTimesRef.current[questionId] || 0) + deltaSec;
    accumulatedTimesRef.current[questionId] = total;
    questionEnteredAtRef.current = Date.now();
    return total;
  }, []);

  const persistAnswerToBackend = useCallback(
    async (questionId: string, selectedOptionId: string | null, responseTimeSeconds: number) => {
      if (!sessionId) return;
      setSaveState('saving');
      try {
        const res = await apiRequest<{ saved: boolean; remainingSeconds?: number }>(
          `/api/test/sessions/${sessionId}/answers`,
          {
            method: 'POST',
            body: JSON.stringify({ questionId, selectedOptionId, responseTimeSeconds }),
          }
        );
        if (typeof res.remainingSeconds === 'number') {
          effectiveDeadlineMsRef.current = Date.now() + res.remainingSeconds * 1000;
        }
        setSaveState('saved');
      } catch (err: any) {
        if (err instanceof ApiError && err.status === 409 && err.data?.resultId) {
          submittedRef.current = true;
          sessionStorage.removeItem(`${INDEX_STORAGE_PREFIX}${sessionId}`);
          navigate(`/result/${err.data.resultId}`, { replace: true });
          return;
        }
        setSaveState('idle');
      }
    },
    [navigate, sessionId]
  );

  const handleComplete = useCallback(async () => {
    if (submittedRef.current || !sessionId) return;
    submittedRef.current = true;
    setConfirmFinishOpen(false);
    setPhase('submitting');
    setError('');

    const currentQ = questions[currentIdx];
    const finalAnswers: Record<string, SavedAnswer> = { ...answers };
    if (currentQ) {
      const elapsedTotal = flushQuestionElapsed(currentQ.id);
      if (finalAnswers[currentQ.id]) {
        finalAnswers[currentQ.id] = {
          ...finalAnswers[currentQ.id],
          responseTimeSeconds: elapsedTotal,
        };
      }
    }

    try {
      const res = await apiRequest<{ resultId: string }>(
        `/api/test/sessions/${sessionId}/complete`,
        {
          method: 'POST',
          body: JSON.stringify({ answers: finalAnswers }),
        }
      );
      sessionStorage.removeItem(`${INDEX_STORAGE_PREFIX}${sessionId}`);
      navigate(`/result/${res.resultId}`, { replace: true });
    } catch (err: any) {
      submittedRef.current = false;
      setPhase('running');
      setError(err.message || 'Não foi possível finalizar a avaliação. Tente novamente.');
    }
  }, [answers, currentIdx, flushQuestionElapsed, navigate, questions, sessionId]);

  // Authoritative countdown tick derived from backend deadline
  useEffect(() => {
    if (phase !== 'running') return;

    const timer = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((effectiveDeadlineMsRef.current - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem <= 0) {
        window.clearInterval(timer);
        handleComplete();
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [phase, handleComplete]);

  const startTest = async () => {
    setError('');
    setPhase('starting');
    try {
      const data = await apiRequest<SessionResponse>('/api/test/sessions', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      hydrateRunningSession(data);
    } catch (err: any) {
      setPhase('intro');
      setError(err.message || 'Não foi possível iniciar sua avaliação.');
    }
  };

  const currentQ = questions[currentIdx];

  const handleSelectOption = (optionId: string) => {
    if (!currentQ) return;
    const totalTime = flushQuestionElapsed(currentQ.id);
    const nextAnswer: SavedAnswer = {
      selectedOptionId: optionId,
      responseTimeSeconds: totalTime,
    };
    setAnswers((prev) => ({ ...prev, [currentQ.id]: nextAnswer }));
    setSkippedIds((prev) => {
      const copy = { ...prev };
      delete copy[currentQ.id];
      return copy;
    });
    persistAnswerToBackend(currentQ.id, optionId, totalTime);
  };

  const goToIndex = (nextIdx: number) => {
    if (!currentQ || nextIdx < 0 || nextIdx >= questions.length || nextIdx === currentIdx) return;
    const totalTime = flushQuestionElapsed(currentQ.id);
    const existing = answers[currentQ.id];
    if (existing) {
      setAnswers((prev) => ({
        ...prev,
        [currentQ.id]: { ...existing, responseTimeSeconds: totalTime },
      }));
      persistAnswerToBackend(currentQ.id, existing.selectedOptionId, totalTime);
    }
    setCurrentIdx(nextIdx);
    questionEnteredAtRef.current = Date.now();
  };

  const handleSkip = () => {
    if (!currentQ) return;
    const totalTime = flushQuestionElapsed(currentQ.id);
    const existingOpt = answers[currentQ.id]?.selectedOptionId ?? null;
    if (!existingOpt) {
      setSkippedIds((prev) => ({ ...prev, [currentQ.id]: true }));
      setAnswers((prev) => ({
        ...prev,
        [currentQ.id]: { selectedOptionId: null, responseTimeSeconds: totalTime },
      }));
      persistAnswerToBackend(currentQ.id, null, totalTime);
    }

    if (currentIdx < questions.length - 1) {
      setCurrentIdx(currentIdx + 1);
      questionEnteredAtRef.current = Date.now();
    } else {
      setConfirmFinishOpen(true);
    }
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const answeredCount = Object.values(answers).filter((a) => Boolean(a.selectedOptionId)).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);
  const progressPct = questions.length > 0 ? ((currentIdx + 1) / questions.length) * 100 : 0;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-navy-900">
      {/* Minimalist Distraction-Free Top Bar (No navigation menus!) */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="container flex h-12 max-w-4xl items-center justify-between gap-3">
          {phase === 'running' ? (
            <div className="opacity-85">
              <BrandLogo className="scale-90 origin-left" />
            </div>
          ) : (
            <Link to="/" className="opacity-90 hover:opacity-100">
              <BrandLogo className="scale-90 origin-left" />
            </Link>
          )}

          {phase === 'running' && currentQ && (
            <div className="flex items-center gap-3">
              <span className="hidden text-xs font-semibold text-slate-500 sm:inline">
                Pergunta{' '}
                <strong className="text-navy-900">
                  {currentIdx + 1} / {questions.length}
                </strong>
              </span>

              <div
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tabular-nums transition-colors sm:text-sm ${
                  secondsLeft <= 120
                    ? 'bg-red-100 text-red-700'
                    : secondsLeft <= 300
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-navy-900 text-white'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {formatTimer(secondsLeft)}
              </div>
            </div>
          )}
        </div>

        {/* Sleek top progress bar during test */}
        {phase === 'running' && (
          <div className="h-1.5 w-full bg-slate-100">
            <div
              className="h-full bg-gradient-to-r from-violet-600 to-indigo-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </header>

      <main className="container flex flex-1 flex-col justify-start max-w-3xl py-3 sm:py-5">
        {error && (
          <Card className="mb-3 border-red-200 bg-red-50">
            <CardContent className="flex items-center gap-3 p-3.5 text-sm text-red-700">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{error}</span>
            </CardContent>
          </Card>
        )}

        {/* LOADING */}
        {phase === 'loading' && (
          <Card>
            <CardContent className="flex flex-col items-center py-16">
              <div className="h-9 w-9 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
              <p className="mt-4 text-sm text-slate-500">Verificando sessão de avaliação...</p>
            </CardContent>
          </Card>
        )}

        {/* INTRO SCREEN — CTA IMMEDIATELY ABOVE THE FOLD */}
        {(phase === 'intro' || phase === 'starting') && (
          <Card className="overflow-hidden border-slate-200 shadow-lg">
            <div className="bg-navy-900 px-5 py-5 text-white sm:px-7 sm:py-6">
              <Badge className="bg-violet-600 text-white">Avaliação IQ Test</Badge>
              <h1 className="mt-2.5 text-2xl font-extrabold leading-tight sm:text-3xl">
                Prepare-se para iniciar seu teste
              </h1>
              <p className="mt-1.5 text-sm text-slate-300">
                {questionsCount} perguntas em dificuldade progressiva, até {durationMinutes} minutos
                — sem precisar criar conta antes.
              </p>

              <div className="mt-5">
                <Button
                  size="lg"
                  className="h-14 w-full rounded-xl bg-violet-600 px-8 text-lg font-extrabold text-white shadow-lg shadow-violet-950/40 hover:bg-violet-500"
                  onClick={startTest}
                  disabled={phase === 'starting'}
                >
                  <Play className="h-5 w-5 fill-current" />
                  {phase === 'starting'
                    ? `Preparando suas ${questionsCount} perguntas...`
                    : 'Iniciar meu teste'}
                </Button>
              </div>
            </div>

            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center sm:text-left">
                  <p className="text-[11px] font-medium text-slate-500">Perguntas</p>
                  <p className="mt-0.5 font-display text-base font-extrabold text-navy-900 sm:text-lg">
                    {questionsCount} questões
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center sm:text-left">
                  <p className="text-[11px] font-medium text-slate-500">Tempo Máximo</p>
                  <p className="mt-0.5 font-display text-base font-extrabold text-navy-900 sm:text-lg">
                    {durationMinutes} min
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center sm:text-left">
                  <p className="text-[11px] font-medium text-slate-500">Habilidades</p>
                  <p className="mt-0.5 font-display text-base font-extrabold text-navy-900 sm:text-lg">
                    5 categorias
                  </p>
                </div>
              </div>

              <ul className="space-y-1.5 text-xs text-slate-600 sm:text-sm">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
                  Respostas salvas automaticamente — você pode atualizar a página sem perder o progresso.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
                  Você pode voltar, avançar ou pular perguntas para revisar antes do tempo acabar.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
                  Ao zerar o cronômetro, suas respostas salvas são enviadas automaticamente.
                </li>
              </ul>

              <div className="pt-1 text-center sm:text-left">
                <Button size="sm" variant="ghost" className="text-slate-500" asChild>
                  <Link to="/">
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Voltar ao início
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* RUNNING SCREEN — COMPACT ONE-SCREEN QUESTION LAYOUT */}
        {phase === 'running' && currentQ && (
          <div className="space-y-3">
            {/* Compact progress meta row */}
            <div className="flex items-center justify-between text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <span className="font-bold text-navy-900">
                  Pergunta {currentIdx + 1} de {questions.length}
                </span>
                <span>•</span>
                <span>{answeredCount} respondidas</span>
              </div>
              <div className="flex items-center gap-2">
                {saveState === 'saving' && <span className="text-slate-400">Salvando...</span>}
                {saveState === 'saved' && (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600">
                    <Check className="h-3.5 w-3.5" />
                    Salvo
                  </span>
                )}
              </div>
            </div>

            {/* Question Card */}
            <Card className="border-slate-200/90 shadow-md">
              <CardContent className="p-4 sm:p-5">
                <QuestionCardView
                  question={currentQ}
                  selectedOptionId={answers[currentQ.id]?.selectedOptionId}
                  onSelectOption={handleSelectOption}
                />

                {/* Primary Controls: Voltar | Pular | Avançar / Finalizar */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => goToIndex(currentIdx - 1)}
                    disabled={currentIdx === 0}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Voltar
                  </Button>

                  <div className="flex items-center gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={handleSkip}>
                      <SkipForward className="h-4 w-4" />
                      Pular
                    </Button>

                    {currentIdx < questions.length - 1 ? (
                      <Button type="button" size="sm" onClick={() => goToIndex(currentIdx + 1)}>
                        Avançar
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        className="bg-violet-600 hover:bg-violet-700"
                        onClick={() => setConfirmFinishOpen(true)}
                      >
                        <Flag className="h-4 w-4" />
                        Finalizar
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Compact Question Map + Always-available Finish button */}
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-violet-200" /> Respondida
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-amber-200" /> Pulada
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-slate-200" /> Pendente
                  </span>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmFinishOpen(true)}
                  className="h-7 px-2.5 text-xs font-semibold"
                >
                  <Flag className="h-3 w-3 text-violet-600" />
                  Finalizar teste
                </Button>
              </div>

              <div className="grid grid-cols-10 gap-1">
                {questions.map((q, idx) => {
                  const isAnswered = Boolean(answers[q.id]?.selectedOptionId);
                  const isSkipped = !isAnswered && Boolean(skippedIds[q.id]);
                  const isCurrent = idx === currentIdx;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => goToIndex(idx)}
                      className={`h-7 rounded-md text-[11px] font-bold transition-colors ${
                        isCurrent
                          ? 'bg-navy-900 text-white ring-2 ring-violet-500 ring-offset-1'
                          : isAnswered
                          ? 'bg-violet-100 text-violet-800 hover:bg-violet-200'
                          : isSkipped
                          ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                          : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* SUBMITTING */}
        {phase === 'submitting' && (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-20 text-center">
              <div className="h-12 w-12 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
              <h2 className="mt-5 text-xl font-bold text-navy-900">
                Finalizando sua avaliação...
              </h2>
              <p className="mt-2 max-w-sm text-sm text-slate-500">
                Estamos calculando sua pontuação nas 5 habilidades cognitivas e preparando seu
                resultado.
              </p>
            </CardContent>
          </Card>
        )}
      </main>

      {/* Finish Confirmation Dialog */}
      <Dialog open={confirmFinishOpen} onOpenChange={setConfirmFinishOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Finalizar avaliação agora?</DialogTitle>
            <DialogDescription>
              {unansweredCount > 0
                ? `Você respondeu ${answeredCount} de ${questions.length} perguntas. Ainda existem ${unansweredCount} pergunta(s) sem resposta ou puladas.`
                : `Parabéns! Você respondeu todas as ${questions.length} perguntas.`}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setConfirmFinishOpen(false)}>
              Revisar perguntas
            </Button>
            <Button onClick={handleComplete}>
              <Flag className="h-4 w-4" />
              Confirmar e finalizar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
