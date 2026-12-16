import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Mail,
  Play,
  Plus,
  Send,
  Server,
  Trash2,
} from 'lucide-react';
import { AdminLayout } from '@/components/AdminLayout';
import { RichEmailEditor } from '@/components/RichEmailEditor';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import { formatDateTimeBR } from '@/lib/utils';

type TriggerEvent = 'test_completed' | 'payment_confirmed';
type DelayUnit = 'immediate' | 'minutes' | 'hours' | 'days';
type PaymentCondition = 'any' | 'unpaid_only' | 'paid_only';

interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  body_html: string;
  trigger_event: TriggerEvent;
  delay_value: number;
  delay_unit: DelayUnit;
  payment_condition: PaymentCondition;
  active: boolean;
  sent_count: number;
  failed_count: number;
  rule_summary: string;
  created_at: string;
  updated_at: string;
}

interface SmtpSettings {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  hasPassword: boolean;
  fromName: string;
  fromEmail: string;
  replyTo: string;
}

interface EmailLogItem {
  id: string;
  template_id: string;
  template_name: string | null;
  result_id: string;
  recipient_email: string;
  subject: string;
  status: 'sent' | 'failed' | 'skipped';
  error_message: string;
  sent_at: string;
}

const DEFAULT_NEW_HTML = `<p>Olá, <strong>{{nome}}</strong>!</p>
<p>Seu resultado na <strong>{{plataforma}}</strong> está disponível ({{acertos}} de {{total_perguntas}} acertos — {{percentual}}).</p>
<div data-cta-button="payment" style="text-align:center;margin:28px 0;">
  <a href="{{link_pagamento}}" style="display:inline-block;background-color:#7C3AED;color:#FFFFFF;font-weight:700;font-size:15px;text-decoration:none;padding:14px 28px;border-radius:10px;">Desbloquear meu Relatório Completo</a>
</div>`;

function buildLiveRulePreview(
  triggerEvent: TriggerEvent,
  delayValue: number,
  delayUnit: DelayUnit,
  paymentCondition: PaymentCondition
): string {
  const triggerText =
    triggerEvent === 'payment_confirmed'
      ? 'após confirmar o pagamento'
      : 'após concluir o teste';

  let delayText = 'Imediatamente';
  if (delayUnit !== 'immediate') {
    const n = Math.max(1, Number(delayValue) || 1);
    const labels: Record<Exclude<DelayUnit, 'immediate'>, [string, string]> = {
      minutes: ['minuto', 'minutos'],
      hours: ['hora', 'horas'],
      days: ['dia', 'dias'],
    };
    const [s, p] = labels[delayUnit];
    delayText = `${n} ${n === 1 ? s : p}`;
  }

  let condText = ' (em qualquer status de pagamento)';
  if (paymentCondition === 'unpaid_only') condText = ', somente se NÃO tiver pago';
  if (paymentCondition === 'paid_only') condText = ', somente se JÁ tiver pago';

  return `Será enviado ${delayText.toLowerCase()} ${triggerText}${condText}.`;
}

export function AdminEmailsPage() {
  const [activeTab, setActiveTab] = useState('templates');
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [logs, setLogs] = useState<EmailLogItem[]>([]);
  const [smtp, setSmtp] = useState<SmtpSettings>({
    enabled: false,
    host: '',
    port: 587,
    secure: false,
    user: '',
    hasPassword: false,
    fromName: 'IQ Test',
    fromEmail: '',
    replyTo: '',
  });
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpTestEmail, setSmtpTestEmail] = useState('');
  const [loading, setLoading] = useState(true);

  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [smtpFeedback, setSmtpFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [processingQueue, setProcessingQueue] = useState(false);
  const [queueFeedback, setQueueFeedback] = useState('');

  // Template Create/Edit Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplSubject, setTplSubject] = useState('');
  const [tplBody, setTplBody] = useState(DEFAULT_NEW_HTML);
  const [tplTrigger, setTplTrigger] = useState<TriggerEvent>('test_completed');
  const [tplDelayUnit, setTplDelayUnit] = useState<DelayUnit>('immediate');
  const [tplDelayValue, setTplDelayValue] = useState('2');
  const [tplCondition, setTplCondition] = useState<PaymentCondition>('unpaid_only');
  const [tplActive, setTplActive] = useState(true);
  const [tplSaving, setTplSaving] = useState(false);
  const [tplError, setTplError] = useState('');

  // Preview Modal
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewSubject, setPreviewSubject] = useState('');
  const [previewHtml, setPreviewHtml] = useState('');

  // Send Test Modal
  const [sendTestOpen, setSendTestOpen] = useState(false);
  const [sendTestTpl, setSendTestTpl] = useState<EmailTemplate | null>(null);
  const [sendTestTo, setSendTestTo] = useState('');
  const [sendTestBusy, setSendTestBusy] = useState(false);
  const [sendTestMsg, setSendTestMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [tplRes, smtpRes, logsRes] = await Promise.all([
        apiRequest<{ templates: EmailTemplate[] }>('/api/admin/emails/templates'),
        apiRequest<{ smtp: SmtpSettings }>('/api/admin/emails/smtp'),
        apiRequest<{ logs: EmailLogItem[] }>('/api/admin/emails/logs'),
      ]);
      setTemplates(tplRes.templates);
      setSmtp(smtpRes.smtp);
      setLogs(logsRes.logs);
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openNewTemplate = () => {
    setEditingId(null);
    setTplName('');
    setTplSubject('{{primeiro_nome}}, seu resultado da {{plataforma}} está disponível');
    setTplBody(DEFAULT_NEW_HTML);
    setTplTrigger('test_completed');
    setTplDelayUnit('days');
    setTplDelayValue('2');
    setTplCondition('unpaid_only');
    setTplActive(true);
    setTplError('');
    setEditorOpen(true);
  };

  const openEditTemplate = (t: EmailTemplate) => {
    setEditingId(t.id);
    setTplName(t.name);
    setTplSubject(t.subject);
    setTplBody(t.body_html);
    setTplTrigger(t.trigger_event);
    setTplDelayUnit(t.delay_unit);
    setTplDelayValue(String(t.delay_value || 1));
    setTplCondition(t.payment_condition);
    setTplActive(t.active);
    setTplError('');
    setEditorOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setTplError('');
    if (tplName.trim().length < 2) {
      setTplError('Informe um nome para identificar este e-mail.');
      return;
    }
    if (tplSubject.trim().length < 2) {
      setTplError('Informe o assunto do e-mail.');
      return;
    }
    if (!tplBody.trim()) {
      setTplError('Escreva o conteúdo do e-mail.');
      return;
    }

    const payload = {
      name: tplName.trim(),
      subject: tplSubject.trim(),
      body_html: tplBody,
      trigger_event: tplTrigger,
      delay_unit: tplDelayUnit,
      delay_value: tplDelayUnit === 'immediate' ? 0 : Math.max(1, parseInt(tplDelayValue, 10) || 1),
      payment_condition: tplCondition,
      active: tplActive,
    };

    setTplSaving(true);
    try {
      if (editingId) {
        await apiRequest(`/api/admin/emails/templates/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/admin/emails/templates', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setEditorOpen(false);
      await loadAll();
    } catch (err: any) {
      setTplError(err.message || 'Erro ao salvar e-mail.');
    } finally {
      setTplSaving(false);
    }
  };

  const handleToggleActive = async (t: EmailTemplate, nextActive: boolean) => {
    setTemplates((prev) =>
      prev.map((item) => (item.id === t.id ? { ...item, active: nextActive } : item))
    );
    try {
      await apiRequest(`/api/admin/emails/templates/${t.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ active: nextActive }),
      });
    } catch {
      await loadAll();
    }
  };

  const handleDeleteTemplate = async (t: EmailTemplate) => {
    if (!window.confirm(`Deseja excluir o e-mail "${t.name}"?`)) return;
    try {
      await apiRequest(`/api/admin/emails/templates/${t.id}`, { method: 'DELETE' });
      await loadAll();
    } catch {
      // ignore
    }
  };

  const handleOpenPreview = async (subject: string, bodyHtml: string) => {
    try {
      const res = await apiRequest<{ subject: string; html: string }>('/api/admin/emails/preview', {
        method: 'POST',
        body: JSON.stringify({ subject, body_html: bodyHtml }),
      });
      setPreviewSubject(res.subject);
      setPreviewHtml(res.html);
      setPreviewOpen(true);
    } catch {
      // ignore
    }
  };

  const handleSendTemplateTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendTestTpl) return;
    setSendTestBusy(true);
    setSendTestMsg(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/admin/emails/templates/${sendTestTpl.id}/send-test`,
        {
          method: 'POST',
          body: JSON.stringify({ toEmail: sendTestTo.trim() }),
        }
      );
      setSendTestMsg({ type: 'ok', text: res.message });
    } catch (err: any) {
      setSendTestMsg({ type: 'err', text: err.message || 'Falha ao enviar e-mail de teste.' });
    } finally {
      setSendTestBusy(false);
    }
  };

  const handleSaveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmtpFeedback(null);
    setSmtpSaving(true);
    try {
      const res = await apiRequest<{ smtp: SmtpSettings; message: string }>('/api/admin/emails/smtp', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: smtp.enabled,
          host: smtp.host,
          port: Number(smtp.port) || 587,
          secure: smtp.secure,
          user: smtp.user,
          pass: smtpPassword || undefined,
          fromName: smtp.fromName,
          fromEmail: smtp.fromEmail,
          replyTo: smtp.replyTo,
        }),
      });
      setSmtp(res.smtp);
      setSmtpPassword('');
      setSmtpFeedback({ type: 'ok', text: res.message });
    } catch (err: any) {
      setSmtpFeedback({ type: 'err', text: err.message || 'Erro ao salvar SMTP.' });
    } finally {
      setSmtpSaving(false);
    }
  };

  const handleTestSmtp = async () => {
    setSmtpFeedback(null);
    setSmtpTesting(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/admin/emails/smtp/test', {
        method: 'POST',
        body: JSON.stringify({ toEmail: smtpTestEmail.trim() }),
      });
      setSmtpFeedback({ type: 'ok', text: res.message });
    } catch (err: any) {
      setSmtpFeedback({ type: 'err', text: err.message || 'Erro ao testar SMTP.' });
    } finally {
      setSmtpTesting(false);
    }
  };

  const handleProcessQueueNow = async () => {
    setProcessingQueue(true);
    setQueueFeedback('');
    try {
      const res = await apiRequest<{
        summary: { skippedReason?: string; evaluatedTemplates: number; sent: number; failed: number };
      }>('/api/admin/emails/process-now', { method: 'POST' });
      if (res.summary.skippedReason === 'smtp_disabled') {
        setQueueFeedback('Envio SMTP está desativado. Ative na aba "Servidor SMTP" para enviar.');
      } else {
        setQueueFeedback(
          `Fila verificada: ${res.summary.sent} enviado(s), ${res.summary.failed} com erro.`
        );
      }
      await loadAll();
    } catch (err: any) {
      setQueueFeedback(err.message || 'Erro ao processar fila.');
    } finally {
      setProcessingQueue(false);
    }
  };

  return (
    <AdminLayout
      title="Automação de E-mails"
      description="Crie e-mails com botão de pagamento, configure regras de envio automático e servidor SMTP."
      actions={
        <Button size="sm" onClick={openNewTemplate}>
          <Plus className="h-4 w-4" />
          Novo E-mail
        </Button>
      }
    >
      <div className="space-y-6">
        {/* SMTP Status Banner */}
        <Card
          className={
            smtp.enabled
              ? 'border-emerald-200 bg-emerald-50/60'
              : 'border-amber-200 bg-amber-50/70'
          }
        >
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              {smtp.enabled ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="h-5 w-5 text-amber-600 shrink-0" />
              )}
              <div className="text-sm">
                <p className="font-bold text-navy-900">
                  {smtp.enabled
                    ? `Envio SMTP ativo (${smtp.host}:${smtp.port})`
                    : 'Envio automático por SMTP ainda não está ativo'}
                </p>
                <p className="text-xs text-slate-600">
                  {smtp.enabled
                    ? 'Os e-mails ativos são disparados automaticamente logo após o teste e conforme as regras agendadas.'
                    : 'Configure seu servidor SMTP na aba "Servidor SMTP" e ative o envio para começar a disparar e-mails.'}
                </p>
              </div>
            </div>
            {!smtp.enabled && (
              <Button size="sm" variant="outline" onClick={() => setActiveTab('smtp')}>
                <Server className="h-4 w-4" />
                Configurar SMTP
              </Button>
            )}
          </CardContent>
        </Card>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full max-w-xl grid-cols-3">
            <TabsTrigger value="templates">E-mails e Regras ({templates.length})</TabsTrigger>
            <TabsTrigger value="smtp">Servidor SMTP</TabsTrigger>
            <TabsTrigger value="logs">Histórico ({logs.length})</TabsTrigger>
          </TabsList>

          {/* TAB 1: TEMPLATES & RULES */}
          <TabsContent value="templates" className="space-y-4">
            {loading ? (
              <Card>
                <CardContent className="flex justify-center py-14">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
                </CardContent>
              </Card>
            ) : templates.length === 0 ? (
              <Card>
                <CardContent className="p-10 text-center space-y-3">
                  <Mail className="mx-auto h-10 w-10 text-slate-300" />
                  <p className="font-semibold text-navy-900">Nenhum e-mail cadastrado</p>
                  <Button onClick={openNewTemplate}>
                    <Plus className="h-4 w-4" />
                    Criar primeiro e-mail
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4">
                {templates.map((t) => (
                  <Card
                    key={t.id}
                    className={t.active ? 'border-slate-200' : 'border-slate-200 bg-slate-50/70 opacity-80'}
                  >
                    <CardContent className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-navy-900">{t.name}</h3>
                          <Badge variant={t.active ? 'success' : 'secondary'}>
                            {t.active ? 'Ativo' : 'Inativo'}
                          </Badge>
                          <Badge variant="outline" className="gap-1 text-[11px]">
                            <Clock className="h-3 w-3 text-violet-600" />
                            {t.rule_summary}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-600 truncate">
                          <strong>Assunto:</strong> {t.subject}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Enviados: <strong className="text-slate-600">{t.sent_count}</strong>
                          {t.failed_count > 0 && (
                            <>
                              {' '}
                              • Erros: <strong className="text-red-600">{t.failed_count}</strong>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                          <span className="text-xs font-medium text-slate-600">
                            {t.active ? 'Ativo' : 'Inativo'}
                          </span>
                          <Switch
                            checked={t.active}
                            onCheckedChange={(checked) => handleToggleActive(t, checked)}
                            aria-label={`Ativar ou desativar ${t.name}`}
                          />
                        </div>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenPreview(t.subject, t.body_html)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Prévia
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSendTestTpl(t);
                            setSendTestTo(smtpTestEmail || smtp.fromEmail || '');
                            setSendTestMsg(null);
                            setSendTestOpen(true);
                          }}
                        >
                          <Send className="h-3.5 w-3.5" />
                          Testar
                        </Button>

                        <Button size="sm" variant="secondary" onClick={() => openEditTemplate(t)}>
                          <Edit3 className="h-3.5 w-3.5" />
                          Editar
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          onClick={() => handleDeleteTemplate(t)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* TAB 2: SMTP CONFIGURATION */}
          <TabsContent value="smtp" className="space-y-6">
            <Card className="max-w-3xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Server className="h-5 w-5 text-violet-600" />
                  Configuração do Servidor SMTP
                </CardTitle>
                <CardDescription>
                  Informe os dados do seu provedor de e-mail (ex.: Hostinger, Zoho, Brevo, Amazon
                  SES, Gmail com senha de app, Resend SMTP).
                </CardDescription>
              </CardHeader>
              <CardContent>
                {smtpFeedback && (
                  <div
                    className={`mb-4 flex items-center gap-2 rounded-xl p-3 text-xs font-medium ${
                      smtpFeedback.type === 'ok'
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {smtpFeedback.type === 'ok' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0" />
                    )}
                    <span>{smtpFeedback.text}</span>
                  </div>
                )}

                <form onSubmit={handleSaveSmtp} className="space-y-5">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <p className="text-sm font-bold text-navy-900">
                        Ativar envio automático de e-mails
                      </p>
                      <p className="text-xs text-slate-500">
                        Quando desativado, nenhum e-mail automático será disparado.
                      </p>
                    </div>
                    <Switch
                      checked={smtp.enabled}
                      onCheckedChange={(checked) => setSmtp((s) => ({ ...s, enabled: checked }))}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="smtp-host">Servidor SMTP (Host)</Label>
                      <Input
                        id="smtp-host"
                        placeholder="Ex.: smtp.hostinger.com ou smtp.gmail.com"
                        value={smtp.host}
                        onChange={(e) => setSmtp((s) => ({ ...s, host: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="smtp-port">Porta</Label>
                      <Input
                        id="smtp-port"
                        type="number"
                        placeholder="587"
                        value={smtp.port}
                        onChange={(e) =>
                          setSmtp((s) => ({ ...s, port: parseInt(e.target.value, 10) || 587 }))
                        }
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5">
                    <div>
                      <p className="text-xs font-semibold text-navy-900">
                        Conexão SSL/TLS direta (porta 465)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Deixe desligado para STARTTLS (porta 587). Ligue para SSL direto (porta 465).
                      </p>
                    </div>
                    <Switch
                      checked={smtp.secure}
                      onCheckedChange={(checked) => setSmtp((s) => ({ ...s, secure: checked }))}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="smtp-user">Usuário SMTP</Label>
                      <Input
                        id="smtp-user"
                        placeholder="contato@seudominio.com.br"
                        value={smtp.user}
                        onChange={(e) => setSmtp((s) => ({ ...s, user: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="smtp-pass">Senha SMTP</Label>
                        {smtp.hasPassword && (
                          <span className="text-[11px] font-medium text-emerald-700">
                            Senha salva (deixe vazio para manter)
                          </span>
                        )}
                      </div>
                      <Input
                        id="smtp-pass"
                        type="password"
                        placeholder={smtp.hasPassword ? '••••••••••••' : 'Senha ou chave de app'}
                        value={smtpPassword}
                        onChange={(e) => setSmtpPassword(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="smtp-from-name">Nome do remetente</Label>
                      <Input
                        id="smtp-from-name"
                        placeholder="IQ Test"
                        value={smtp.fromName}
                        onChange={(e) => setSmtp((s) => ({ ...s, fromName: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="smtp-from-email">E-mail remetente</Label>
                      <Input
                        id="smtp-from-email"
                        type="email"
                        placeholder="contato@seudominio.com.br"
                        value={smtp.fromEmail}
                        onChange={(e) => setSmtp((s) => ({ ...s, fromEmail: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="smtp-reply-to">Responder para (opcional)</Label>
                      <Input
                        id="smtp-reply-to"
                        type="email"
                        placeholder="suporte@seudominio.com.br"
                        value={smtp.replyTo}
                        onChange={(e) => setSmtp((s) => ({ ...s, replyTo: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button type="submit" disabled={smtpSaving}>
                      {smtpSaving ? 'Salvando...' : 'Salvar configurações SMTP'}
                    </Button>
                  </div>
                </form>

                {/* Test SMTP connection box */}
                <div className="mt-6 border-t border-slate-200 pt-5 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Testar servidor SMTP (salve antes de testar)
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      type="email"
                      placeholder="Digite seu e-mail para receber um teste (opcional)"
                      value={smtpTestEmail}
                      onChange={(e) => setSmtpTestEmail(e.target.value)}
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handleTestSmtp}
                      disabled={smtpTesting}
                    >
                      <Send className="h-4 w-4" />
                      {smtpTesting ? 'Testando...' : 'Testar conexão SMTP'}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: DELIVERY LOGS */}
          <TabsContent value="logs" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                O agendador verifica envios pendentes automaticamente a cada minuto.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={handleProcessQueueNow}
                disabled={processingQueue}
              >
                <Play className="h-3.5 w-3.5" />
                {processingQueue ? 'Processando...' : 'Processar fila agora'}
              </Button>
            </div>

            {queueFeedback && (
              <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs font-medium text-violet-900">
                {queueFeedback}
              </div>
            )}

            <Card>
              <CardContent className="p-0">
                {logs.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    Nenhum envio registrado até o momento.
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data/Hora</TableHead>
                        <TableHead>Destinatário</TableHead>
                        <TableHead>E-mail / Regra</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Detalhes</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {logs.map((l) => (
                        <TableRow key={l.id}>
                          <TableCell className="text-xs">{formatDateTimeBR(l.sent_at)}</TableCell>
                          <TableCell className="text-xs font-medium text-navy-900">
                            {l.recipient_email}
                          </TableCell>
                          <TableCell className="text-xs">
                            <p className="font-semibold text-navy-900">
                              {l.template_name || 'Template removido'}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate max-w-[260px]">
                              {l.subject}
                            </p>
                          </TableCell>
                          <TableCell>
                            <Badge variant={l.status === 'sent' ? 'success' : 'destructive'}>
                              {l.status === 'sent' ? 'Enviado' : 'Erro'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-slate-500 max-w-[240px] truncate">
                            {l.error_message || 'Entregue ao servidor SMTP'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* CREATE / EDIT EMAIL & RULE DIALOG */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Editar E-mail e Regra' : 'Novo E-mail Automático'}</DialogTitle>
            <DialogDescription>
              Configure o gatilho, prazo, condição de pagamento e escreva a mensagem com formatação
              visual e botão de pagamento em 1 clique.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveTemplate} className="space-y-5">
            {tplError && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{tplError}</span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-8">
                <Label htmlFor="tpl-name">Nome interno do e-mail</Label>
                <Input
                  id="tpl-name"
                  placeholder="Ex.: Lembrete 2 dias após o teste sem pagamento"
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                />
              </div>
              <div className="flex items-end justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 sm:col-span-4">
                <span className="text-xs font-semibold text-navy-900">
                  {tplActive ? 'E-mail Ativo' : 'E-mail Inativo'}
                </span>
                <Switch checked={tplActive} onCheckedChange={setTplActive} />
              </div>
            </div>

            {/* Sending Rule Configurator */}
            <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-violet-800">
                Regra de Envio Automático
              </p>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="tpl-trigger">Gatilho (quando conta o tempo)</Label>
                  <select
                    id="tpl-trigger"
                    value={tplTrigger}
                    onChange={(e) => setTplTrigger(e.target.value as TriggerEvent)}
                    className="flex h-10 w-full rounded-lg border border-input bg-white px-3 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="test_completed">Após concluir o teste</option>
                    <option value="payment_confirmed">Após confirmar o pagamento</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="tpl-delay-unit">Tempo de espera</Label>
                  <div className="flex gap-2">
                    {tplDelayUnit !== 'immediate' && (
                      <Input
                        type="number"
                        min={1}
                        max={365}
                        value={tplDelayValue}
                        onChange={(e) => setTplDelayValue(e.target.value)}
                        className="w-20"
                      />
                    )}
                    <select
                      id="tpl-delay-unit"
                      value={tplDelayUnit}
                      onChange={(e) => setTplDelayUnit(e.target.value as DelayUnit)}
                      className="flex h-10 flex-1 rounded-lg border border-input bg-white px-3 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="immediate">Imediatamente</option>
                      <option value="minutes">Minutos depois</option>
                      <option value="hours">Horas depois</option>
                      <option value="days">Dias depois</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="tpl-cond">Condição de pagamento</Label>
                  <select
                    id="tpl-cond"
                    value={tplCondition}
                    onChange={(e) => setTplCondition(e.target.value as PaymentCondition)}
                    className="flex h-10 w-full rounded-lg border border-input bg-white px-3 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="unpaid_only">Somente se NÃO pagou</option>
                    <option value="paid_only">Somente se JÁ pagou</option>
                    <option value="any">Qualquer situação</option>
                  </select>
                </div>
              </div>

              <p className="text-xs font-medium text-violet-900">
                Resumo da regra:{' '}
                <strong>
                  {buildLiveRulePreview(
                    tplTrigger,
                    parseInt(tplDelayValue, 10) || 1,
                    tplDelayUnit,
                    tplCondition
                  )}
                </strong>
              </p>
            </div>

            {/* Subject */}
            <div className="space-y-1.5">
              <Label htmlFor="tpl-subject">Assunto do e-mail</Label>
              <Input
                id="tpl-subject"
                placeholder="Ex.: {{primeiro_nome}}, seu resultado está pronto!"
                value={tplSubject}
                onChange={(e) => setTplSubject(e.target.value)}
              />
            </div>

            {/* Rich Editor */}
            <div className="space-y-1.5">
              <Label>Conteúdo do e-mail</Label>
              <RichEmailEditor value={tplBody} onChange={setTplBody} />
            </div>

            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenPreview(tplSubject, tplBody)}
              >
                <Eye className="h-4 w-4" />
                Visualizar prévia
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setEditorOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={tplSaving}>
                  {tplSaving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Criar e-mail'}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* PREVIEW DIALOG */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Prévia do E-mail (com dados de exemplo)</DialogTitle>
            <DialogDescription>
              <strong>Assunto:</strong> {previewSubject}
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            <iframe
              title="Prévia do e-mail"
              srcDoc={previewHtml}
              sandbox=""
              className="h-[460px] w-full bg-white"
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* SEND TEST DIALOG */}
      <Dialog open={sendTestOpen} onOpenChange={setSendTestOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Enviar E-mail de Teste</DialogTitle>
            <DialogDescription>
              Envia uma cópia de &ldquo;{sendTestTpl?.name}&rdquo; preenchida com dados de exemplo
              usando seu servidor SMTP configurado.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSendTemplateTest} className="space-y-4">
            {sendTestMsg && (
              <div
                className={`rounded-xl p-3 text-xs font-medium ${
                  sendTestMsg.type === 'ok'
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {sendTestMsg.text}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="send-test-to">E-mail de destino</Label>
              <Input
                id="send-test-to"
                type="email"
                placeholder="seu@email.com"
                value={sendTestTo}
                onChange={(e) => setSendTestTo(e.target.value)}
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setSendTestOpen(false)}>
                Fechar
              </Button>
              <Button type="submit" disabled={sendTestBusy}>
                <Send className="h-4 w-4" />
                {sendTestBusy ? 'Enviando...' : 'Enviar teste'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
