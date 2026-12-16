import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Copy, Image as ImageIcon, Save, Upload, X } from 'lucide-react';
import { AdminLayout } from '@/components/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { invalidateBrandCache } from '@/components/BrandLogo';
import { apiRequest } from '@/lib/api';
import { CATEGORY_LIST, QuestionCategory } from '@/lib/utils';

type CategoryDistribution = Record<QuestionCategory, number>;

export function AdminSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [siteName, setSiteName] = useState('IQ Test');
  const [siteLogo, setSiteLogo] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [reportPrice, setReportPrice] = useState('29.90');
  const [reportOriginalPrice, setReportOriginalPrice] = useState('59.90');
  const [testDurationMinutes, setTestDurationMinutes] = useState('25');
  const [questionsPerTest, setQuestionsPerTest] = useState('40');
  const [distribution, setDistribution] = useState<CategoryDistribution>({
    visual_matrix: 12,
    visual_sequence: 8,
    spatial_reasoning: 8,
    numerical_reasoning: 6,
    logical_reasoning: 6,
  });
  const [activeCounts, setActiveCounts] = useState<Record<string, number>>({});
  const [totalActive, setTotalActive] = useState(40);

  const [asaasEnv, setAsaasEnv] = useState<'sandbox' | 'production'>('sandbox');
  const [asaasWebhookToken, setAsaasWebhookToken] = useState('');
  const [asaasApiKeyInput, setAsaasApiKeyInput] = useState('');
  const [asaasConfigured, setAsaasConfigured] = useState(false);
  const [asaasMasked, setAsaasMasked] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const webhookFullUrl = `${window.location.origin}/api/webhooks/asaas`;

  const loadSettings = () => {
    setLoading(true);
    apiRequest<{ settings: any }>('/api/admin/settings')
      .then((res) => {
        const s = res.settings;
        setSiteName(s.site_name || 'IQ Test');
        setSiteLogo(s.site_logo || '');
        setSupportEmail(s.support_email || '');
        setReportPrice(s.report_price || '29.90');
        setReportOriginalPrice(s.report_original_price || '59.90');
        setTestDurationMinutes(s.test_duration_minutes || '25');
        setQuestionsPerTest(s.questions_per_test || '40');
        if (s.category_distribution) {
          setDistribution(s.category_distribution);
        }
        setActiveCounts(s.active_question_counts || {});
        setTotalActive(s.total_active_questions || 0);
        setAsaasEnv(s.asaas_env === 'production' ? 'production' : 'sandbox');
        setAsaasWebhookToken(s.asaas_webhook_token || '');
        setAsaasConfigured(Boolean(s.asaas_api_key_configured));
        setAsaasMasked(s.asaas_api_key_masked || '');
        setAsaasApiKeyInput('');
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleUploadLogo = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append('logo', file);
      const res = await fetch('/api/admin/settings/logo', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao enviar logo.');
      setSiteLogo(data.url);
      invalidateBrandCache();
      setFeedback({ type: 'ok', text: 'Logo atualizado com sucesso.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Erro ao enviar logo.' });
    } finally {
      setUploadingLogo(false);
    }
  };

  const distSum = Object.values(distribution).reduce((acc, v) => acc + (Number(v) || 0), 0);
  const targetQ = parseInt(questionsPerTest, 10) || 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (distSum !== targetQ) {
      setFeedback({
        type: 'err',
        text: `A soma das categorias (${distSum}) deve ser igual à quantidade de perguntas do teste (${targetQ}).`,
      });
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        site_name: siteName,
        site_logo: siteLogo,
        support_email: supportEmail,
        report_price: reportPrice,
        report_original_price: reportOriginalPrice,
        test_duration_minutes: testDurationMinutes,
        questions_per_test: questionsPerTest,
        category_distribution: distribution,
        asaas_env: asaasEnv,
        asaas_webhook_token: asaasWebhookToken,
      };
      if (asaasApiKeyInput.trim()) {
        payload.asaas_api_key = asaasApiKeyInput.trim();
      }
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      invalidateBrandCache();
      setFeedback({ type: 'ok', text: 'Configurações salvas com sucesso.' });
      loadSettings();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Erro ao salvar configurações.' });
    } finally {
      setSaving(false);
    }
  };

  const clearAsaasKey = async () => {
    if (!window.confirm('Remover chave da API do Asaas e retornar ao modo demonstração?')) return;
    await apiRequest('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ asaas_api_key: '__CLEAR__' }),
    });
    loadSettings();
  };

  return (
    <AdminLayout
      title="Configurações da Plataforma"
      description="Defina identidade, logo, preço, duração, distribuição das categorias e gateway de pagamento."
    >
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="max-w-3xl space-y-6">
          {feedback && (
            <div
              className={`flex items-center gap-2 rounded-xl border p-3.5 text-sm font-medium ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              {feedback.text}
            </div>
          )}

          {/* Brand & Contact */}
          <Card>
            <CardHeader>
              <CardTitle>Identidade e Contato</CardTitle>
              <CardDescription>Nome da plataforma, logo personalizado e e-mail de contato.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3.5 space-y-2">
                <Label className="text-xs font-bold text-navy-900">
                  URL do Webhook para cadastrar no painel do Asaas
                </Label>
                <div className="flex gap-2">
                  <Input readOnly value={webhookFullUrl} className="bg-white font-mono text-xs" />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard.writeText(webhookFullUrl).then(() => {
                        setCopiedWebhook(true);
                        setTimeout(() => setCopiedWebhook(false), 2000);
                      });
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedWebhook ? 'Copiado!' : 'Copiar'}
                  </Button>
                </div>
                <p className="text-[11px] text-slate-600">
                  Eventos recomendados no Asaas: <code>PAYMENT_RECEIVED</code>,{' '}
                  <code>PAYMENT_CONFIRMED</code>, <code>PAYMENT_REFUNDED</code>,{' '}
                  <code>PAYMENT_OVERDUE</code> e <code>PAYMENT_DELETED</code>.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Nome da Plataforma</Label>
                  <Input value={siteName} onChange={(e) => setSiteName(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label>E-mail de Contato</Label>
                  <Input
                    type="email"
                    value={supportEmail}
                    onChange={(e) => setSupportEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Logo Uploader */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <Label>Logo da Plataforma (PNG, JPEG, WebP ou SVG)</Label>
                <div className="flex flex-wrap items-center gap-3">
                  {siteLogo ? (
                    <div className="relative flex h-16 w-16 items-center justify-center rounded-xl border bg-white p-1.5">
                      <img src={siteLogo} alt="Logo" className="max-h-full max-w-full object-contain" />
                      <button
                        type="button"
                        onClick={() => setSiteLogo('')}
                        className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white"
                        title="Remover logo"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                      <ImageIcon className="h-5 w-5" />
                    </div>
                  )}

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50">
                    <Upload className="h-4 w-4 text-violet-600" />
                    {uploadingLogo ? 'Enviando...' : 'Enviar Logo'}
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      disabled={uploadingLogo}
                      onChange={(e) => {
                        handleUploadLogo(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Pricing & Test Rules */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Preço, Regras do Teste e Distribuição</CardTitle>
                  <CardDescription>
                    Validado automaticamente contra o total de perguntas ativas no banco ({totalActive}{' '}
                    ativas).
                  </CardDescription>
                </div>
                <Badge variant={distSum === targetQ ? 'success' : 'destructive'}>
                  Soma das categorias: {distSum} / {targetQ}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Preço do Relatório (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={reportPrice}
                    onChange={(e) => setReportPrice(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Preço Original / Ancoragem (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={reportOriginalPrice}
                    onChange={(e) => setReportOriginalPrice(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Duração do Teste (minutos)</Label>
                  <Input
                    type="number"
                    min={5}
                    max={120}
                    value={testDurationMinutes}
                    onChange={(e) => setTestDurationMinutes(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Quantidade de Perguntas (máx. ativas: {totalActive})</Label>
                  <Input
                    type="number"
                    min={5}
                    max={100}
                    value={questionsPerTest}
                    onChange={(e) => setQuestionsPerTest(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* 5 Categories Distribution */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <Label>Distribuição das 5 Categorias</Label>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {CATEGORY_LIST.map((cat) => {
                    const available = activeCounts[cat.key] ?? 0;
                    const configured = distribution[cat.key] ?? 0;
                    const exceeds = configured > available;
                    return (
                      <div key={cat.key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-navy-900">{cat.label}</span>
                          <span
                            className={`text-[11px] font-semibold ${
                              exceeds ? 'text-red-600' : 'text-slate-500'
                            }`}
                          >
                            {available} ativas
                          </span>
                        </div>
                        <Input
                          type="number"
                          min={0}
                          max={available}
                          value={configured}
                          onChange={(e) =>
                            setDistribution((d) => ({
                              ...d,
                              [cat.key]: Math.max(0, parseInt(e.target.value || '0', 10)),
                            }))
                          }
                          className={exceeds ? 'border-red-500' : ''}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Payment Gateway (Asaas) */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Gateway de Pagamentos (Asaas)</CardTitle>
                  <CardDescription>
                    Webhook URL: <code className="text-xs">/api/webhooks/asaas</code>
                  </CardDescription>
                </div>
                <Badge variant={asaasConfigured ? 'success' : 'warning'}>
                  {asaasConfigured ? `Conectado (${asaasEnv})` : 'Modo Demonstração'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3.5 space-y-2">
                <Label className="text-xs font-bold text-navy-900">
                  URL do Webhook para cadastrar no painel do Asaas
                </Label>
                <div className="flex gap-2">
                  <Input readOnly value={webhookFullUrl} className="bg-white font-mono text-xs" />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard.writeText(webhookFullUrl).then(() => {
                        setCopiedWebhook(true);
                        setTimeout(() => setCopiedWebhook(false), 2000);
                      });
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedWebhook ? 'Copiado!' : 'Copiar'}
                  </Button>
                </div>
                <p className="text-[11px] text-slate-600">
                  Eventos recomendados no Asaas: <code>PAYMENT_RECEIVED</code>,{' '}
                  <code>PAYMENT_CONFIRMED</code>, <code>PAYMENT_REFUNDED</code>,{' '}
                  <code>PAYMENT_OVERDUE</code> e <code>PAYMENT_DELETED</code>.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Ambiente Asaas</Label>
                  <Select value={asaasEnv} onValueChange={(v: any) => setAsaasEnv(v)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sandbox">Sandbox (Testes)</SelectItem>
                      <SelectItem value="production">Produção (Real)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Token do Webhook (asaas-access-token)</Label>
                  <Input
                    value={asaasWebhookToken}
                    onChange={(e) => setAsaasWebhookToken(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>
                  Chave da API Asaas {asaasConfigured && `(atual: ${asaasMasked})`}
                </Label>
                <Input
                  type="password"
                  value={asaasApiKeyInput}
                  onChange={(e) => setAsaasApiKeyInput(e.target.value)}
                  placeholder={
                    asaasConfigured
                      ? 'Deixe em branco para manter a chave atual'
                      : '$aact_... (deixe vazio para modo demonstração)'
                  }
                />
                {asaasConfigured && (
                  <button
                    type="button"
                    onClick={clearAsaasKey}
                    className="text-xs font-medium text-red-600 hover:underline"
                  >
                    Remover chave salva e voltar ao modo demonstração
                  </button>
                )}
              </div>
            </CardContent>
          </Card>

          <Button type="submit" size="lg" disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? 'Salvando...' : 'Salvar Configurações'}
          </Button>
        </form>
      )}
    </AdminLayout>
  );
}
