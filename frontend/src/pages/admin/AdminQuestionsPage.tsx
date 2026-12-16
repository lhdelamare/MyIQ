import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileJson,
  Image as ImageIcon,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AdminLayout } from '@/components/AdminLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { QuestionCardView } from '@/components/QuestionCardView';
import { apiRequest, uploadQuestionImage } from '@/lib/api';
import {
  CATEGORY_LIST,
  CATEGORY_META,
  QUESTION_TYPE_META,
  QuestionCategory,
  QuestionFormatType,
} from '@/lib/utils';

interface AdminOption {
  id: string;
  optionText: string;
  optionImage: string | null;
  displayOrder: number;
}

interface AdminQuestion {
  id: string;
  category: QuestionCategory;
  difficulty: number;
  questionType: QuestionFormatType;
  questionText: string;
  questionImage: string | null;
  correctOptionId: string | null;
  correctIndex: number;
  options: AdminOption[];
  explanation: string;
  active: boolean;
  createdAt: string;
}

interface QuestionFormState {
  category: QuestionCategory;
  difficulty: number;
  questionType: QuestionFormatType;
  questionText: string;
  questionImage: string | null;
  options: Array<{ optionText: string; optionImage: string | null }>;
  correctIndex: number;
  explanation: string;
  active: boolean;
}

const SHORT_PROMPT_SUGGESTIONS = [
  'Complete a sequência.',
  'Qual figura está faltando?',
  'Qual figura é diferente?',
  'Qual é a próxima figura?',
  'Complete a matriz.',
];

const EMPTY_FORM: QuestionFormState = {
  category: 'visual_matrix',
  difficulty: 1,
  questionType: 'visual_visual',
  questionText: 'Qual figura está faltando?',
  questionImage: null,
  options: [
    { optionText: '', optionImage: null },
    { optionText: '', optionImage: null },
    { optionText: '', optionImage: null },
    { optionText: '', optionImage: null },
  ],
  correctIndex: 0,
  explanation: '',
  active: true,
};

const SAMPLE_IMPORT_JSON = JSON.stringify(
  {
    questions: [
      {
        category: 'numerical_reasoning',
        difficulty: 2,
        questionType: 'text_text',
        questionText: 'Complete a sequência: 4, 8, 12, 16, ?',
        questionImage: null,
        options: [
          { optionText: '18', optionImage: null },
          { optionText: '20', optionImage: null },
          { optionText: '22', optionImage: null },
          { optionText: '24', optionImage: null },
        ],
        correctIndex: 1,
        explanation: 'Soma constante de +4 a cada termo (16 + 4 = 20).',
        active: true,
      },
    ],
  },
  null,
  2
);

export function AdminQuestionsPage() {
  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [summary, setSummary] = useState<Array<{ category: string; total: number; active_count: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [filterCat, setFilterCat] = useState('all');
  const [filterDiff, setFilterDiff] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [search, setSearch] = useState('');

  // Create / Edit Dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<QuestionFormState>(EMPTY_FORM);
  const [formTab, setFormTab] = useState<'editor' | 'preview'>('editor');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);

  // Standalone View / Test Preview Dialog
  const [previewQuestion, setPreviewQuestion] = useState<AdminQuestion | null>(null);
  const [previewSelectedOpt, setPreviewSelectedOpt] = useState<string | null>(null);
  const [previewShowAnswer, setPreviewShowAnswer] = useState(true);

  // Import JSON Dialog
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [importDetails, setImportDetails] = useState<Array<{ index: number; error: string }>>([]);
  const [importing, setImporting] = useState(false);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4500);
  };

  const loadQuestions = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (filterCat !== 'all') params.set('category', filterCat);
    if (filterDiff !== 'all') params.set('difficulty', filterDiff);
    if (filterType !== 'all') params.set('questionType', filterType);
    if (filterStatus !== 'all') params.set('active', filterStatus);
    if (search.trim()) params.set('search', search.trim());

    apiRequest<{
      questions: AdminQuestion[];
      summary: Array<{ category: string; total: number; active_count: number }>;
    }>(`/api/admin/questions?${params.toString()}`)
      .then((res) => {
        setQuestions(res.questions);
        setSummary(res.summary || []);
      })
      .catch((err) => showToast('err', err.message || 'Erro ao carregar perguntas.'))
      .finally(() => setLoading(false));
  }, [filterCat, filterDiff, filterType, filterStatus, search]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  const openNew = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      options: [
        { optionText: '', optionImage: null },
        { optionText: '', optionImage: null },
        { optionText: '', optionImage: null },
        { optionText: '', optionImage: null },
      ],
    });
    setFormTab('editor');
    setFormError('');
    setDialogOpen(true);
  };

  const openEdit = (q: AdminQuestion) => {
    setEditingId(q.id);
    const opts = Array.from({ length: 4 }, (_, idx) => ({
      optionText: q.options[idx]?.optionText || '',
      optionImage: q.options[idx]?.optionImage || null,
    }));
    setForm({
      category: q.category,
      difficulty: q.difficulty,
      questionType: q.questionType,
      questionText: q.questionText,
      questionImage: q.questionImage,
      options: opts,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      active: q.active,
    });
    setFormTab('editor');
    setFormError('');
    setDialogOpen(true);
  };

  const openPreview = (q: AdminQuestion) => {
    setPreviewQuestion(q);
    setPreviewSelectedOpt(null);
    setPreviewShowAnswer(true);
  };

  const handleImageUpload = async (
    file: File | undefined,
    slot: 'question' | number
  ) => {
    if (!file) return;
    setFormError('');
    setUploadingSlot(String(slot));
    try {
      const uploaded = await uploadQuestionImage(file);
      if (slot === 'question') {
        setForm((f) => ({ ...f, questionImage: uploaded.url }));
      } else {
        setForm((f) => {
          const next = f.options.map((o, i) =>
            i === slot ? { ...o, optionImage: uploaded.url } : o
          );
          return { ...f, options: next };
        });
      }
    } catch (err: any) {
      setFormError(err.message || 'Erro ao enviar imagem.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const validateClientForm = (): string | null => {
    if (form.questionText.trim().length < 3) {
      return 'Informe um enunciado curto (mín. 3 caracteres).';
    }
    if (form.questionText.trim().length > 280) {
      return 'O enunciado deve ser curto (máx. 280 caracteres).';
    }
    if ((form.questionType === 'visual_text' || form.questionType === 'visual_visual') && !form.questionImage) {
      return 'Perguntas visuais exigem uma imagem principal.';
    }
    const sigs = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const letter = String.fromCharCode(65 + i);
      const opt = form.options[i];
      const text = opt.optionText.trim();
      const img = opt.optionImage;
      if (!text && !img) {
        return `Alternativa ${letter} não pode estar vazia.`;
      }
      if ((form.questionType === 'text_text' || form.questionType === 'visual_text') && !text) {
        return `Alternativa ${letter} exige texto neste formato.`;
      }
      if (form.questionType === 'visual_visual' && !img) {
        return `Alternativa ${letter} exige imagem no formato Visual + Alternativas Visuais.`;
      }
      const sig = `${text.toLowerCase()}||${img || ''}`;
      if (sigs.has(sig)) {
        return 'As 4 alternativas precisam ser distintas entre si.';
      }
      sigs.add(sig);
    }
    if (form.explanation.trim().length < 5) {
      return 'Informe a explicação da resposta correta (mín. 5 caracteres).';
    }
    return null;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateClientForm();
    if (validationError) {
      setFormError(validationError);
      setFormTab('editor');
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      const payload = {
        category: form.category,
        difficulty: Number(form.difficulty),
        questionType: form.questionType,
        questionText: form.questionText.trim(),
        questionImage: form.questionImage,
        options: form.options.map((o) => ({
          optionText: o.optionText.trim(),
          optionImage: o.optionImage,
        })),
        correctIndex: form.correctIndex,
        explanation: form.explanation.trim(),
        active: form.active,
      };

      if (editingId) {
        const res = await apiRequest<{ message: string }>(`/api/admin/questions/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('ok', res.message);
      } else {
        const res = await apiRequest<{ message: string }>('/api/admin/questions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('ok', res.message);
      }

      setDialogOpen(false);
      loadQuestions();
    } catch (err: any) {
      setFormError(err.message || 'Erro ao salvar pergunta.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (q: AdminQuestion) => {
    try {
      const res = await apiRequest<{ message: string }>(`/api/admin/questions/${q.id}/duplicate`, {
        method: 'POST',
      });
      showToast('ok', res.message);
      loadQuestions();
    } catch (err: any) {
      showToast('err', err.message || 'Erro ao duplicar pergunta.');
    }
  };

  const handleToggleActive = async (q: AdminQuestion, nextActive: boolean) => {
    try {
      await apiRequest(`/api/admin/questions/${q.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ active: nextActive }),
      });
      setQuestions((prev) =>
        prev.map((item) => (item.id === q.id ? { ...item, active: nextActive } : item))
      );
      showToast('ok', nextActive ? 'Pergunta ativada.' : 'Pergunta desativada.');
    } catch (err: any) {
      showToast('err', err.message || 'Erro ao alterar status.');
    }
  };

  const handleDelete = async (q: AdminQuestion) => {
    if (
      !window.confirm(
        'Excluir esta pergunta? Caso já tenha sido usada em testes, ela será apenas desativada para preservar o histórico.'
      )
    ) {
      return;
    }
    try {
      const res = await apiRequest<{ message: string }>(`/api/admin/questions/${q.id}`, {
        method: 'DELETE',
      });
      showToast('ok', res.message);
      loadQuestions();
    } catch (err: any) {
      showToast('err', err.message || 'Erro ao excluir pergunta.');
    }
  };

  const handleExportJson = () => {
    const params = new URLSearchParams();
    if (filterCat !== 'all') params.set('category', filterCat);
    if (filterDiff !== 'all') params.set('difficulty', filterDiff);
    const url = `/api/admin/questions/export${params.toString() ? `?${params.toString()}` : ''}`;
    window.open(url, '_blank');
  };

  const handleImportFileSelect = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(String(reader.result || ''));
      setImportError('');
      setImportDetails([]);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleRunImport = async () => {
    setImportError('');
    setImportDetails([]);

    let parsedJson: any;
    try {
      parsedJson = JSON.parse(importText);
    } catch {
      setImportError('JSON inválido. Verifique a sintaxe do arquivo.');
      return;
    }

    setImporting(true);
    try {
      const res = await apiRequest<{ importedCount: number; message: string }>(
        '/api/admin/questions/import',
        {
          method: 'POST',
          body: JSON.stringify(parsedJson),
        }
      );
      setImportOpen(false);
      setImportText('');
      showToast('ok', res.message);
      loadQuestions();
    } catch (err: any) {
      setImportError(err.message || 'Falha ao importar JSON.');
      if (err.data?.details) {
        setImportDetails(err.data.details);
      }
    } finally {
      setImporting(false);
    }
  };

  const getSummaryCount = (cat: string) =>
    summary.find((s) => s.category === cat)?.total ?? 0;

  return (
    <AdminLayout
      title="Gerenciamento de Perguntas"
      description="Cadastre, edite, duplique, visualize em preview real, importe e exporte perguntas."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setImportError('');
              setImportDetails([]);
              setImportOpen(true);
            }}
          >
            <Upload className="h-4 w-4" />
            Importar JSON
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportJson}>
            <Download className="h-4 w-4" />
            Exportar JSON
          </Button>
          <Button size="sm" onClick={openNew}>
            <Plus className="h-4 w-4" />
            Nova Pergunta
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {toast && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
              toast.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {toast.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            {toast.text}
          </div>
        )}

        {/* 5 Categories Quick Overview Strip */}
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          {CATEGORY_LIST.map((cat) => {
            const active = filterCat === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setFilterCat(active ? 'all' : cat.key)}
                className={`rounded-2xl border p-4 text-left transition-all ${
                  active
                    ? 'border-violet-600 bg-violet-50/70 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-violet-200'
                }`}
              >
                <p className="text-xs font-semibold text-slate-500">{cat.label}</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-navy-900">
                  {getSummaryCount(cat.key)}
                </p>
              </button>
            );
          })}
        </div>

        {/* Filters bar */}
        <Card>
          <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Buscar enunciado..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <Select value={filterCat} onValueChange={setFilterCat}>
              <SelectTrigger>
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as categorias</SelectItem>
                {CATEGORY_LIST.map((c) => (
                  <SelectItem key={c.key} value={c.key}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterDiff} onValueChange={setFilterDiff}>
              <SelectTrigger>
                <SelectValue placeholder="Dificuldade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas dificuldades</SelectItem>
                <SelectItem value="1">Nível 1 (Muito Fácil)</SelectItem>
                <SelectItem value="2">Nível 2 (Fácil)</SelectItem>
                <SelectItem value="3">Nível 3 (Médio)</SelectItem>
                <SelectItem value="4">Nível 4 (Difícil)</SelectItem>
                <SelectItem value="5">Nível 5 (Muito Difícil)</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger>
                <SelectValue placeholder="Formato" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os formatos</SelectItem>
                <SelectItem value="text_text">Texto / Texto</SelectItem>
                <SelectItem value="visual_text">Visual / Texto</SelectItem>
                <SelectItem value="visual_visual">Visual / Visual</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger>
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os status</SelectItem>
                <SelectItem value="true">Somente ativas</SelectItem>
                <SelectItem value="false">Somente inativas</SelectItem>
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        {/* Questions Table */}
        <Card>
          <CardContent className="p-0">
            {loading ? (
              <div className="flex justify-center py-16">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
              </div>
            ) : questions.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">
                Nenhuma pergunta encontrada com os filtros selecionados.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Pergunta</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Formato</TableHead>
                    <TableHead>Dif.</TableHead>
                    <TableHead>Ativa</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {questions.map((q) => (
                    <TableRow key={q.id}>
                      <TableCell className="max-w-md">
                        <div className="flex items-center gap-3">
                          {q.questionImage ? (
                            <img
                              src={q.questionImage}
                              alt=""
                              className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-contain p-1"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-400">
                              TXT
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="line-clamp-2 font-semibold text-navy-900">
                              {q.questionText}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-400">
                              Correta: {String.fromCharCode(65 + q.correctIndex)}
                              {q.options[q.correctIndex]?.optionText
                                ? ` — ${q.options[q.correctIndex].optionText}`
                                : ' (Imagem)'}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {CATEGORY_META[q.category]?.short || q.category}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {QUESTION_TYPE_META[q.questionType]?.short || q.questionType}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{q.difficulty}/5</Badge>
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={q.active}
                          onCheckedChange={(checked) => handleToggleActive(q, checked)}
                          aria-label="Ativar ou desativar pergunta"
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Visualizar preview no teste"
                            onClick={() => openPreview(q)}
                          >
                            <Eye className="h-4 w-4 text-violet-700" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Editar"
                            onClick={() => openEdit(q)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Duplicar"
                            onClick={() => handleDuplicate(q)}
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Excluir / Desativar"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            onClick={() => handleDelete(q)}
                          >
                            <Trash2 className="h-4 w-4" />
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

      {/* === CREATE / EDIT QUESTION DIALOG (with integrated Live Test Preview Tab) === */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Editar Pergunta' : 'Nova Pergunta'}</DialogTitle>
            <DialogDescription>
              Configure categoria, formato, imagens (PNG, JPEG, WebP ou SVG sanitizado) e visualize
              exatamente como aparecerá no teste.
            </DialogDescription>
          </DialogHeader>

          {formError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {formError}
            </div>
          )}

          <Tabs value={formTab} onValueChange={(v: any) => setFormTab(v)}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="editor">Editor da Pergunta</TabsTrigger>
              <TabsTrigger value="preview">
                <Eye className="mr-1.5 h-4 w-4" />
                Preview Real do Teste
              </TabsTrigger>
            </TabsList>

            <TabsContent value="editor">
              <form onSubmit={handleSave} className="space-y-5">
                {/* Category, Difficulty, Format */}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>Categoria</Label>
                    <Select
                      value={form.category}
                      onValueChange={(v: QuestionCategory) => setForm((f) => ({ ...f, category: v }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CATEGORY_LIST.map((c) => (
                          <SelectItem key={c.key} value={c.key}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Dificuldade (1 a 5)</Label>
                    <Select
                      value={String(form.difficulty)}
                      onValueChange={(v) => setForm((f) => ({ ...f, difficulty: Number(v) }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 - Muito Fácil</SelectItem>
                        <SelectItem value="2">2 - Fácil</SelectItem>
                        <SelectItem value="3">3 - Médio</SelectItem>
                        <SelectItem value="4">4 - Difícil</SelectItem>
                        <SelectItem value="5">5 - Muito Difícil</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Tipo de Pergunta</Label>
                    <Select
                      value={form.questionType}
                      onValueChange={(v: QuestionFormatType) =>
                        setForm((f) => ({ ...f, questionType: v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="text_text">Textual + Alt. Textuais</SelectItem>
                        <SelectItem value="visual_text">Visual + Alt. Textuais</SelectItem>
                        <SelectItem value="visual_visual">Visual + Alt. Visuais</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Short prompt + quick suggestion pills */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Enunciado curto ({form.questionText.length}/280)</Label>
                  </div>
                  <Input
                    value={form.questionText}
                    onChange={(e) => setForm((f) => ({ ...f, questionText: e.target.value }))}
                    placeholder="Ex.: Complete a sequência."
                    maxLength={280}
                    required
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {SHORT_PROMPT_SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, questionText: s }))}
                        className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Question Image Upload (required for visual_text / visual_visual, optional for text_text) */}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <Label>
                      Imagem da Pergunta{' '}
                      {form.questionType === 'text_text' ? '(opcional)' : '(obrigatória)'}
                    </Label>
                    <span className="text-[11px] text-slate-500">
                      PNG, JPEG, WebP ou SVG (máx. 2 MB)
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {form.questionImage ? (
                      <div className="relative flex h-24 w-36 items-center justify-center rounded-xl border bg-white p-2">
                        <img
                          src={form.questionImage}
                          alt="Preview da pergunta"
                          className="max-h-full max-w-full object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, questionImage: null }))}
                          className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shadow"
                          title="Remover imagem"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex h-20 w-28 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                        <ImageIcon className="h-6 w-6" />
                      </div>
                    )}

                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 shadow-xs hover:bg-slate-50">
                      <Upload className="h-4 w-4 text-violet-600" />
                      {uploadingSlot === 'question' ? 'Enviando...' : 'Enviar Imagem'}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
                        className="hidden"
                        disabled={uploadingSlot !== null}
                        onChange={(e) => {
                          handleImageUpload(e.target.files?.[0], 'question');
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>

                {/* 4 Options */}
                <div className="space-y-3">
                  <Label>
                    4 Alternativas (marque exatamente uma correta —{' '}
                    {form.questionType === 'visual_visual'
                      ? 'imagem obrigatória, texto opcional'
                      : 'texto obrigatório, imagem opcional'}
                    )
                  </Label>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {form.options.map((opt, idx) => {
                      const letter = String.fromCharCode(65 + idx);
                      const isCorrect = form.correctIndex === idx;
                      return (
                        <div
                          key={idx}
                          className={`space-y-2.5 rounded-xl border-2 p-3.5 ${
                            isCorrect
                              ? 'border-emerald-500 bg-emerald-50/40'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-navy-900">
                              <input
                                type="radio"
                                name="correctIndex"
                                checked={isCorrect}
                                onChange={() => setForm((f) => ({ ...f, correctIndex: idx }))}
                                className="h-4 w-4 accent-emerald-600"
                              />
                              Alternativa {letter} {isCorrect && '(Correta)'}
                            </label>

                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-violet-50 hover:text-violet-700">
                              <Upload className="h-3 w-3" />
                              {uploadingSlot === String(idx) ? '...' : 'Imagem'}
                              <input
                                type="file"
                                accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
                                className="hidden"
                                disabled={uploadingSlot !== null}
                                onChange={(e) => {
                                  handleImageUpload(e.target.files?.[0], idx);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>

                          {opt.optionImage && (
                            <div className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-lg border bg-white p-1.5">
                              <img
                                src={opt.optionImage}
                                alt={`Alternativa ${letter}`}
                                className="max-h-full max-w-full object-contain"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((f) => ({
                                    ...f,
                                    options: f.options.map((o, i) =>
                                      i === idx ? { ...o, optionImage: null } : o
                                    ),
                                  }))
                                }
                                className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          )}

                          <Input
                            value={opt.optionText}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                options: f.options.map((o, i) =>
                                  i === idx ? { ...o, optionText: e.target.value } : o
                                ),
                              }))
                            }
                            placeholder={
                              form.questionType === 'visual_visual'
                                ? `Legenda opcional ${letter}`
                                : `Texto da alternativa ${letter}`
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Explanation */}
                <div className="space-y-1.5">
                  <Label>Explicação da resposta correta</Label>
                  <Textarea
                    value={form.explanation}
                    onChange={(e) => setForm((f) => ({ ...f, explanation: e.target.value }))}
                    placeholder="Explique brevemente a regra lógica ou visual da resposta correta."
                    required
                  />
                </div>

                {/* Active switch */}
                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                  <div>
                    <Label htmlFor="q-active" className="cursor-pointer">
                      Pergunta ativa no teste
                    </Label>
                    <p className="text-[11px] text-slate-500">
                      Perguntas inativas não entram em novas sessões de avaliação.
                    </p>
                  </div>
                  <Switch
                    id="q-active"
                    checked={form.active}
                    onCheckedChange={(checked) => setForm((f) => ({ ...f, active: checked }))}
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={saving || uploadingSlot !== null}>
                    {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Cadastrar Pergunta'}
                  </Button>
                </div>
              </form>
            </TabsContent>

            {/* Live Test Preview inside Editor */}
            <TabsContent value="preview" className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <QuestionCardView
                  question={{
                    category: form.category,
                    difficulty: form.difficulty,
                    questionType: form.questionType,
                    questionText: form.questionText,
                    questionImage: form.questionImage,
                    options: form.options.map((o, idx) => ({
                      id: `preview-${idx}`,
                      optionText: o.optionText,
                      optionImage: o.optionImage,
                      displayOrder: idx,
                    })),
                  }}
                  correctOptionIndex={form.correctIndex}
                  showCorrectHighlight={true}
                />
              </div>

              {form.explanation && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-900">
                  <strong>Explicação (Alternativa {String.fromCharCode(65 + form.correctIndex)}):</strong>{' '}
                  {form.explanation}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setFormTab('editor')}>
                  Voltar ao Editor
                </Button>
                <Button type="button" onClick={handleSave} disabled={saving}>
                  {saving ? 'Salvando...' : 'Salvar Pergunta'}
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* === STANDALONE VIEW / TEST PREVIEW MODAL === */}
      <Dialog open={Boolean(previewQuestion)} onOpenChange={(o) => !o && setPreviewQuestion(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Preview Exato do Teste</DialogTitle>
            <DialogDescription>
              Simule a experiência do candidato exatamente como esta questão aparece na avaliação.
            </DialogDescription>
          </DialogHeader>

          {previewQuestion && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <QuestionCardView
                  question={previewQuestion}
                  selectedOptionId={previewSelectedOpt}
                  onSelectOption={setPreviewSelectedOpt}
                  correctOptionIndex={previewQuestion.correctIndex}
                  showCorrectHighlight={previewShowAnswer}
                />
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-xs">
                <span className="font-medium text-slate-700">Destacar gabarito no preview</span>
                <Switch checked={previewShowAnswer} onCheckedChange={setPreviewShowAnswer} />
              </div>

              {previewShowAnswer && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs leading-relaxed text-emerald-950">
                  <strong>
                    Resposta correta: Alternativa{' '}
                    {String.fromCharCode(65 + previewQuestion.correctIndex)}
                  </strong>
                  <p className="mt-1">{previewQuestion.explanation}</p>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    const q = previewQuestion;
                    setPreviewQuestion(null);
                    openEdit(q);
                  }}
                >
                  <Pencil className="h-4 w-4" />
                  Editar esta pergunta
                </Button>
                <Button onClick={() => setPreviewQuestion(null)}>Fechar</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* === IMPORT JSON MODAL === */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileJson className="h-5 w-5 text-violet-600" />
              Importar Perguntas via JSON
            </DialogTitle>
            <DialogDescription>
              Envie um arquivo <code>.json</code> ou cole o conteúdo abaixo. Todas as perguntas são
              validadas antes de salvar (4 alternativas distintas, categoria válida e dificuldade 1 a 5).
            </DialogDescription>
          </DialogHeader>

          {importError && (
            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {importError}
              </p>
              {importDetails.length > 0 && (
                <ul className="list-disc pl-5 space-y-0.5">
                  {importDetails.map((d) => (
                    <li key={d.index}>
                      Item #{d.index}: {d.error}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50">
                <Upload className="h-4 w-4 text-violet-600" />
                Selecionar arquivo .json
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    handleImportFileSelect(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => setImportText(SAMPLE_IMPORT_JSON)}
                className="text-xs font-semibold text-violet-700 hover:underline"
              >
                Carregar exemplo de JSON
              </button>
            </div>

            <Textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='{"questions": [ ... ]}'
              className="min-h-[240px] font-mono text-xs"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleRunImport} disabled={importing || !importText.trim()}>
              {importing ? 'Validando e importando...' : 'Importar Perguntas'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
