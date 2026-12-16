import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  Bold,
  Code2,
  CreditCard,
  Eye,
  FileBarChart2,
  Heading2,
  Italic,
  Link2,
  List,
  RemoveFormatting,
  Underline,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface RichEmailEditorProps {
  value: string;
  onChange: (html: string) => void;
}

const TEMPLATE_VARIABLES: Array<{ token: string; label: string }> = [
  { token: '{{primeiro_nome}}', label: 'Primeiro nome' },
  { token: '{{nome}}', label: 'Nome completo' },
  { token: '{{acertos}}', label: 'Acertos' },
  { token: '{{total_perguntas}}', label: 'Total questões' },
  { token: '{{percentual}}', label: 'Percentual' },
  { token: '{{classificacao}}', label: 'Classificação' },
  { token: '{{preco_relatorio}}', label: 'Preço relatório' },
  { token: '{{plataforma}}', label: 'Nome da plataforma' },
];

type ButtonPresetType = 'payment' | 'report' | 'result';

const BUTTON_PRESETS: Record<
  ButtonPresetType,
  { defaultText: string; hrefToken: string; bg: string; label: string }
> = {
  payment: {
    defaultText: 'Desbloquear meu Relatório Completo',
    hrefToken: '{{link_pagamento}}',
    bg: '#7C3AED',
    label: 'Botão de Pagamento',
  },
  report: {
    defaultText: 'Abrir meu Relatório Completo',
    hrefToken: '{{link_relatorio}}',
    bg: '#0B1120',
    label: 'Botão do Relatório',
  },
  result: {
    defaultText: 'Ver meu Resultado Básico',
    hrefToken: '{{link_resultado}}',
    bg: '#4F46E5',
    label: 'Botão do Resultado',
  },
};

export function RichEmailEditor({ value, onChange }: RichEmailEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const [sourceMode, setSourceMode] = useState(false);
  const [buttonPickerOpen, setButtonPickerOpen] = useState(false);
  const [buttonType, setButtonType] = useState<ButtonPresetType>('payment');
  const [buttonText, setButtonText] = useState(BUTTON_PRESETS.payment.defaultText);

  // Sync incoming value when switching templates or exiting source mode
  useEffect(() => {
    if (!sourceMode && editorRef.current && editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value || '<p></p>';
    }
  }, [value, sourceMode]);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (sel && savedRangeRef.current && editorRef.current) {
      editorRef.current.focus();
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    } else if (editorRef.current) {
      editorRef.current.focus();
    }
  };

  const syncFromEditor = () => {
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  const execFormat = (command: string, commandValue?: string) => {
    if (sourceMode) return;
    restoreSelection();
    document.execCommand(command, false, commandValue);
    syncFromEditor();
    saveSelection();
  };

  const insertHtmlAtCursor = (htmlSnippet: string) => {
    if (sourceMode) {
      onChange(`${value}\n${htmlSnippet}`);
      return;
    }
    restoreSelection();
    document.execCommand('insertHTML', false, htmlSnippet);
    syncFromEditor();
    saveSelection();
  };

  const handleInsertLink = () => {
    const url = window.prompt('Cole o link (ou use {{link_pagamento}}):', '{{link_pagamento}}');
    if (!url) return;
    execFormat('createLink', url.trim());
  };

  const handleOpenButtonPicker = (preset: ButtonPresetType) => {
    saveSelection();
    setButtonType(preset);
    setButtonText(BUTTON_PRESETS[preset].defaultText);
    setButtonPickerOpen(true);
  };

  const handleInsertButton = () => {
    const preset = BUTTON_PRESETS[buttonType];
    const safeLabel = (buttonText.trim() || preset.defaultText)
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const snippet = `<div data-cta-button="${buttonType}" style="text-align:center;margin:24px 0;"><a href="${preset.hrefToken}" style="display:inline-block;background-color:${preset.bg};color:#FFFFFF;font-weight:700;font-size:15px;text-decoration:none;padding:14px 28px;border-radius:10px;">${safeLabel}</a></div><p><br></p>`;
    insertHtmlAtCursor(snippet);
    setButtonPickerOpen(false);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Formatting Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 px-2.5 py-2">
        <button
          type="button"
          title="Negrito"
          disabled={sourceMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('bold')}
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
        >
          <Bold className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Itálico"
          disabled={sourceMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('italic')}
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
        >
          <Italic className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Sublinhado"
          disabled={sourceMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('underline')}
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
        >
          <Underline className="h-4 w-4" />
        </button>

        <span className="mx-1 h-5 w-px bg-slate-200" />

        <button
          type="button"
          title="Título"
          disabled={sourceMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('formatBlock', 'h3')}
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
        >
          <Heading2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Lista"
          disabled={sourceMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('insertUnorderedList')}
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
        >
          <List className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Alinhar à esquerda"
          disabled={sourceMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('justifyLeft')}
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
        >
          <AlignLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Centralizar"
          disabled={sourceMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('justifyCenter')}
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
        >
          <AlignCenter className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Inserir link"
          disabled={sourceMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleInsertLink}
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
        >
          <Link2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Limpar formatação"
          disabled={sourceMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('removeFormat')}
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
        >
          <RemoveFormatting className="h-4 w-4" />
        </button>

        <span className="mx-1 h-5 w-px bg-slate-200" />

        {/* One-click Payment & Report CTA Button Inserters */}
        <Button
          type="button"
          size="sm"
          variant="default"
          className="h-8 text-xs"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handleOpenButtonPicker('payment')}
        >
          <CreditCard className="h-3.5 w-3.5" />
          + Botão de Pagamento
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 text-xs"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handleOpenButtonPicker('report')}
        >
          <FileBarChart2 className="h-3.5 w-3.5" />
          + Botão Relatório
        </Button>

        <div className="ml-auto">
          <button
            type="button"
            onClick={() => setSourceMode((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            {sourceMode ? (
              <>
                <Eye className="h-3.5 w-3.5" />
                Visual
              </>
            ) : (
              <>
                <Code2 className="h-3.5 w-3.5" />
                HTML
              </>
            )}
          </button>
        </div>
      </div>

      {/* Inline CTA Button Customizer Bar */}
      {buttonPickerOpen && (
        <div className="flex flex-wrap items-end gap-2 border-b border-violet-200 bg-violet-50/70 p-3">
          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-navy-900">Destino do botão</span>
            <div className="flex gap-1">
              {(['payment', 'report', 'result'] as ButtonPresetType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setButtonType(t);
                    setButtonText(BUTTON_PRESETS[t].defaultText);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    buttonType === t
                      ? 'bg-violet-600 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {BUTTON_PRESETS[t].label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-w-[200px] flex-1 space-y-1">
            <span className="text-[11px] font-semibold text-navy-900">Texto do botão</span>
            <Input
              value={buttonText}
              onChange={(e) => setButtonText(e.target.value)}
              placeholder="Ex.: Desbloquear meu Relatório Completo"
              className="h-8 text-xs"
            />
          </div>

          <div className="flex gap-1.5">
            <Button type="button" size="sm" className="h-8 text-xs" onClick={handleInsertButton}>
              Inserir botão
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              onClick={() => setButtonPickerOpen(false)}
            >
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {/* Variable Quick-Insert Chips */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-white px-3 py-2">
        <span className="text-[11px] font-semibold text-slate-500">Inserir campo dinâmico:</span>
        {TEMPLATE_VARIABLES.map((v) => (
          <button
            key={v.token}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertHtmlAtCursor(v.token)}
            className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] font-medium text-violet-800 hover:bg-violet-100"
            title={`Insere ${v.token}`}
          >
            + {v.label}
          </button>
        ))}
      </div>

      {/* Editor Body */}
      {sourceMode ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-[280px] w-full resize-y p-4 font-mono text-xs text-slate-800 focus:outline-none"
          placeholder="<p>Olá {{nome}}, ...</p>"
        />
      ) : (
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={syncFromEditor}
          onKeyUp={saveSelection}
          onMouseUp={saveSelection}
          onBlur={saveSelection}
          className="min-h-[280px] max-h-[460px] overflow-y-auto p-4 text-sm leading-relaxed text-slate-800 focus:outline-none [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-navy-900 [&_h3]:my-2 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-2 [&_a]:underline"
        />
      )}
    </div>
  );
}
