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
    <div className="space-y-3">
      {/* Header metadata */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {questionNumber !== undefined && totalQuestions !== undefined && (
            <span className="text-xs font-bold text-navy-900">
              Questão {questionNumber}/{totalQuestions}
            </span>
          )}
          <Badge variant="default" className="text-[11px] py-0.5">
            {CATEGORY_META[question.category]?.label || question.category}
          </Badge>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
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
      <h2 className="whitespace-pre-line text-base font-bold leading-snug text-navy-900 sm:text-lg">
        {question.questionText || 'Enunciado da pergunta...'}
      </h2>

      {/* Optional / Visual Question Image */}
      {question.questionImage && (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50/80 p-2.5">
          <img
            src={question.questionImage}
            alt="Figura da questão"
            className="max-h-44 w-auto max-w-full object-contain sm:max-h-52"
          />
        </div>
      )}

      {/* Options: 2x2 visual grid for visual_visual, compact vertical list for text options */}
      {isVisualOptions ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {question.options.map((opt, idx) => {
            const letter = String.fromCharCode(65 + idx);
            const isSelected = selectedOptionId === opt.id;
            const isCorrect = showCorrectHighlight && correctOptionIndex === idx;

            return (
              <button
                key={opt.id || idx}
                type="button"
                onClick={() => onSelectOption?.(opt.id)}
                className={`group relative flex flex-col items-center justify-center rounded-xl border-2 p-2.5 transition-all ${
                  isCorrect
                    ? 'border-emerald-500 bg-emerald-50/70 shadow-sm'
                    : isSelected
                    ? 'border-violet-600 bg-violet-50/80 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-violet-300 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded text-[11px] font-bold ${
                    isCorrect
                      ? 'bg-emerald-600 text-white'
                      : isSelected
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {letter}
                </span>

                <div className="mt-2.5 flex h-16 w-16 items-center justify-center sm:h-20 sm:w-20">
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
                  <span className="mt-1.5 text-center text-xs font-medium text-navy-900">
                    {opt.optionText}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {question.options.map((opt, idx) => {
            const letter = String.fromCharCode(65 + idx);
            const isSelected = selectedOptionId === opt.id;
            const isCorrect = showCorrectHighlight && correctOptionIndex === idx;

            return (
              <button
                key={opt.id || idx}
                type="button"
                onClick={() => onSelectOption?.(opt.id)}
                className={`flex w-full items-center gap-3 rounded-xl border-2 px-3.5 py-2.5 text-left transition-all ${
                  isCorrect
                    ? 'border-emerald-500 bg-emerald-50/70 text-navy-900'
                    : isSelected
                    ? 'border-violet-600 bg-violet-50/80 text-navy-900 shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                    isCorrect
                      ? 'bg-emerald-600 text-white'
                      : isSelected
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {letter}
                </span>
                <span className="text-sm font-medium sm:text-[15px]">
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
