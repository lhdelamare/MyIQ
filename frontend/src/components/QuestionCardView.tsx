import { Badge } from '@/components/ui/badge';
import { CATEGORY_META } from '@/lib/utils';

export interface RenderableOption {
  id: string;
  optionText: string;
  optionImage: string | null;
  displayOrder: number;
}

export interface RenderableQuestion {
  id?: string;
  category: string;
  difficulty: number;
  questionType: 'text_text' | 'visual_text' | 'visual_visual';
  questionText: string;
  questionImage: string | null;
  options: RenderableOption[];
}

export function QuestionCardView({
  question,
  selectedOptionId,
  correctOptionIndex,
  onSelectOption,
  questionNumber,
  totalQuestions,
  answeredCount,
  showCorrectHighlight = false,
}: {
  question: RenderableQuestion;
  selectedOptionId?: string | null;
  correctOptionIndex?: number;
  onSelectOption?: (optionId: string) => void;
  questionNumber?: number;
  totalQuestions?: number;
  answeredCount?: number;
  showCorrectHighlight?: boolean;
}) {
  const isVisualOptions =
    question.questionType === 'visual_visual' ||
    question.options.some((o) => Boolean(o.optionImage));

  return (
    <div className="space-y-5">
      {/* Header metadata */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {questionNumber !== undefined && totalQuestions !== undefined && (
            <span className="text-xs font-bold text-navy-900">
              Questão {questionNumber}/{totalQuestions}
            </span>
          )}
          <Badge variant="default">
            {CATEGORY_META[question.category]?.label || question.category}
          </Badge>
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Dificuldade {question.difficulty}/5
          </span>
        </div>
        {answeredCount !== undefined && totalQuestions !== undefined && (
          <span className="text-xs text-slate-500">
            {answeredCount} de {totalQuestions} respondidas
          </span>
        )}
      </div>

      {/* Short prompt */}
      <h2 className="whitespace-pre-line text-lg font-bold leading-snug text-navy-900 sm:text-xl">
        {question.questionText || 'Enunciado da pergunta...'}
      </h2>

      {/* Optional / Visual Question Image */}
      {question.questionImage && (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
          <img
            src={question.questionImage}
            alt="Figura da questão"
            className="max-h-72 w-auto max-w-full object-contain"
          />
        </div>
      )}

      {/* Options: 2x2 visual grid for visual_visual, vertical list for text options */}
      {isVisualOptions ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {question.options.map((opt, idx) => {
            const letter = String.fromCharCode(65 + idx);
            const isSelected = selectedOptionId === opt.id;
            const isCorrect = showCorrectHighlight && correctOptionIndex === idx;

            return (
              <button
                key={opt.id || idx}
                type="button"
                onClick={() => onSelectOption?.(opt.id)}
                className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 p-3 transition-all ${
                  isCorrect
                    ? 'border-emerald-500 bg-emerald-50/70 shadow-sm'
                    : isSelected
                    ? 'border-violet-600 bg-violet-50/80 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-violet-300 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`absolute left-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold ${
                    isCorrect
                      ? 'bg-emerald-600 text-white'
                      : isSelected
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {letter}
                </span>

                <div className="mt-4 flex h-24 w-24 items-center justify-center sm:h-28 sm:w-28">
                  {opt.optionImage ? (
                    <img
                      src={opt.optionImage}
                      alt={opt.optionText || `Alternativa ${letter}`}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-slate-400">Sem imagem</span>
                  )}
                </div>

                {opt.optionText && (
                  <span className="mt-2 text-center text-xs font-medium text-navy-900">
                    {opt.optionText}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {question.options.map((opt, idx) => {
            const letter = String.fromCharCode(65 + idx);
            const isSelected = selectedOptionId === opt.id;
            const isCorrect = showCorrectHighlight && correctOptionIndex === idx;

            return (
              <button
                key={opt.id || idx}
                type="button"
                onClick={() => onSelectOption?.(opt.id)}
                className={`flex w-full items-center gap-3.5 rounded-xl border-2 px-4 py-3.5 text-left transition-all ${
                  isCorrect
                    ? 'border-emerald-500 bg-emerald-50/70 text-navy-900'
                    : isSelected
                    ? 'border-violet-600 bg-violet-50/80 text-navy-900 shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${
                    isCorrect
                      ? 'bg-emerald-600 text-white'
                      : isSelected
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {letter}
                </span>
                <span className="text-sm font-medium sm:text-base">
                  {opt.optionText || `Alternativa ${letter}`}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
