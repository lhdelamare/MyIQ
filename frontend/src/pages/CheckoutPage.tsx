import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Barcode,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { formatBRL } from '@/lib/utils';

interface CheckoutInfo {
  attempt: {
    id: string;
    levelLabel: string;
    totalQuestions: number;
    durationSeconds: number;
    isUnlocked: boolean;
  };
  pricing: {
    amount: number;
    originalAmount: number;
    currency: string;
  };
  asaas: {
    configured: boolean;
    env: 'sandbox' | 'production';
  };
  existingPayment: PaymentResult | null;
}

interface PaymentResult {
  id: string;
  attemptId?: string;
  asaasPaymentId?: string;
  billingType: 'PIX' | 'CREDIT_CARD' | 'BOLETO' | 'UNDEFINED';
  amount: number;
  status: string;
  invoiceUrl?: string;
  pixQrCode?: string;
  pixPayload?: string;
  isDemo?: boolean;
  // Snake case fallback from existingPayment DB row
  billing_type?: string;
  invoice_url?: string;
  pix_qr_code?: string;
  pix_payload?: string;
  is_demo?: number;
}

const METHODS = [
  {
    id: 'PIX' as const,
    label: 'PIX',
    sub: 'Aprovação instantânea',
    icon: QrCode,
  },
  {
    id: 'UNDEFINED' as const,
    label: 'Cartão / Checkout Asaas',
    sub: 'Cartão de crédito ou PIX via link seguro',
    icon: CreditCard,
  },
  {
    id: 'BOLETO' as const,
    label: 'Boleto Bancário',
    sub: 'Compensação em até 1 dia útil',
    icon: Barcode,
  },
];

export function CheckoutPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [info, setInfo] = useState<CheckoutInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [billingType, setBillingType] = useState<'PIX' | 'UNDEFINED' | 'BOLETO'>('PIX');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerCpf, setCustomerCpf] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');

  const [creating, setCreating] = useState(false);
  const [payment, setPayment] = useState<PaymentResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (user) {
      setCustomerName((prev) => prev || user.name);
      setCustomerEmail((prev) => prev || user.email);
      setCustomerCpf((prev) => prev || user.cpf || '');
      setCustomerPhone((prev) => prev || user.phone || '');
    }
  }, [user]);

  useEffect(() => {
    if (!id) return;
    apiRequest<CheckoutInfo>(`/api/checkout/${id}/info`)
      .then((res) => {
        setInfo(res);
        if (res.attempt.isUnlocked) {
          setConfirmed(true);
        } else if (res.existingPayment && res.existingPayment.status === 'pending') {
          const ep = res.existingPayment;
          setPayment({
            id: ep.id,
            billingType: (ep.billingType || ep.billing_type || 'PIX') as any,
            amount: res.pricing.amount,
            status: ep.status,
            invoiceUrl: ep.invoiceUrl || ep.invoice_url || '',
            pixQrCode: ep.pixQrCode || ep.pix_qr_code || '',
            pixPayload: ep.pixPayload || ep.pix_payload || '',
            isDemo: Boolean(ep.isDemo ?? ep.is_demo),
          });
        }
      })
      .catch((err) => setError(err.message || 'Avaliação não encontrada.'))
      .finally(() => setLoading(false));
  }, [id]);

  // Automatic status polling every 3s while payment is pending (detects Asaas webhook immediately)
  useEffect(() => {
    if (!payment || payment.status === 'paid' || confirmed) return;
    const interval = window.setInterval(async () => {
      try {
        const res = await apiRequest<{ status: string; unlocked: boolean }>(
          `/api/checkout/payment/${payment.id}/status`
        );
        if (res.unlocked || res.status === 'paid') {
          setConfirmed(true);
          window.clearInterval(interval);
        }
      } catch {
        // ignore transient polling error
      }
    }, 3000);

    return () => window.clearInterval(interval);
  }, [payment, confirmed]);

  // Automatically redirect to the user's report right after payment confirmation
  useEffect(() => {
    if (!confirmed || !id) return;
    const timer = window.setTimeout(() => {
      if (user) {
        navigate(`/reports/${id}`, { replace: true });
      } else {
        navigate(`/login?redirect=${encodeURIComponent(`/reports/${id}`)}`, { replace: true });
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [confirmed, id, navigate, user]);

  const handleGenerateCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError('');
    setCreating(true);
    try {
      const res = await apiRequest<{ alreadyUnlocked?: boolean; payment?: PaymentResult }>(
        `/api/checkout/${id}/pay`,
        {
          method: 'POST',
          body: JSON.stringify({
            billingType,
            customerName,
            customerEmail,
            customerCpf,
            customerPhone,
          }),
        }
      );

      if (res.alreadyUnlocked) {
        setConfirmed(true);
        return;
      }

      if (res.payment) {
        setPayment(res.payment);
        if (res.payment.status === 'paid') {
          setConfirmed(true);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao gerar cobrança.');
    } finally {
      setCreating(false);
    }
  };

  const handleCheckStatus = async () => {
    if (!payment) return;
    setChecking(true);
    try {
      const res = await apiRequest<{ status: string; unlocked: boolean }>(
        `/api/checkout/payment/${payment.id}/status`
      );
      if (res.unlocked || res.status === 'paid') {
        setConfirmed(true);
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao verificar pagamento.');
    } finally {
      setChecking(false);
    }
  };

  const handleSimulateConfirm = async () => {
    if (!payment) return;
    setChecking(true);
    setError('');
    try {
      await apiRequest(`/api/checkout/payment/${payment.id}/simulate-confirm`, {
        method: 'POST',
      });
      setConfirmed(true);
    } catch (err: any) {
      setError(err.message || 'Falha ao confirmar pagamento simulado.');
    } finally {
      setChecking(false);
    }
  };

  const copyPixPayload = (payload: string) => {
    navigator.clipboard.writeText(payload).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  const goToReport = () => {
    if (!id) return;
    if (user) {
      navigate(`/reports/${id}`);
    } else {
      navigate(`/register?redirect=${encodeURIComponent(`/reports/${id}`)}`);
    }
  };

  return (
    <Layout>
      <div className="container max-w-5xl py-8 sm:py-12">
        {loading && (
          <Card>
            <CardContent className="flex flex-col items-center py-20">
              <div className="h-9 w-9 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
              <p className="mt-4 text-sm text-slate-600">Preparando checkout seguro...</p>
            </CardContent>
          </Card>
        )}

        {!loading && error && !info && (
          <Card className="border-red-200 bg-red-50">
            <CardContent className="p-8 text-center">
              <p className="font-semibold text-red-700">{error}</p>
              <Button className="mt-4" asChild>
                <Link to="/test">Voltar para avaliação</Link>
              </Button>
            </CardContent>
          </Card>
        )}

        {!loading && info && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Badge className="mb-2">Checkout Seguro • Asaas</Badge>
                <h1 className="text-2xl font-extrabold text-navy-900 sm:text-3xl">
                  Liberar Relatório Cognitivo Completo
                </h1>
              </div>
              {!info.asaas.configured && (
                <Badge variant="warning" className="px-3 py-1">
                  Modo Demonstração Local (configure ASAAS_API_KEY para cobranças reais)
                </Badge>
              )}
            </div>

            {confirmed ? (
              <Card className="border-emerald-200 bg-emerald-50/70 shadow-md">
                <CardContent className="flex flex-col items-center py-12 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="h-9 w-9" />
                  </div>
                  <h2 className="mt-4 text-2xl font-extrabold text-navy-900">
                    Pagamento confirmado!
                  </h2>
                  <p className="mt-2 max-w-md text-sm text-slate-600">
                    {user
                      ? 'Seu relatório completo já foi liberado. Redirecionando automaticamente para o seu relatório...'
                      : 'Seu relatório completo já foi liberado! Redirecionando para você acessar sua conta...'}
                  </p>
                  <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                    <Button size="lg" onClick={goToReport}>
                      {user ? 'Abrir Relatório Agora' : 'Criar Conta e Ver Relatório'}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                    {user ? (
                      <Button size="lg" variant="outline" asChild>
                        <Link to="/dashboard">Ir para o Dashboard</Link>
                      </Button>
                    ) : (
                      <Button size="lg" variant="outline" asChild>
                        <Link to={`/login?redirect=${encodeURIComponent(`/reports/${id}`)}`}>
                          Já tenho conta • Entrar
                        </Link>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Left: Payment form or generated Asaas invoice */}
                <div className="lg:col-span-7">
                  {error && (
                    <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  {!payment ? (
                    <Card className="shadow-md">
                      <CardHeader>
                        <CardTitle>Dados para Cobrança</CardTitle>
                        <CardDescription>
                          Preencha seus dados para gerar a cobrança segura pelo Asaas.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <form onSubmit={handleGenerateCharge} className="space-y-5">
                          <div className="space-y-2">
                            <Label>Forma de Pagamento</Label>
                            <div className="grid gap-2.5 sm:grid-cols-3">
                              {METHODS.map((m) => {
                                const Icon = m.icon;
                                const active = billingType === m.id;
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => setBillingType(m.id)}
                                    className={`flex flex-col items-start rounded-xl border-2 p-3.5 text-left transition-all ${
                                      active
                                        ? 'border-violet-600 bg-violet-50/70'
                                        : 'border-slate-200 bg-white hover:border-slate-300'
                                    }`}
                                  >
                                    <Icon
                                      className={`h-5 w-5 ${
                                        active ? 'text-violet-700' : 'text-slate-500'
                                      }`}
                                    />
                                    <span className="mt-2 text-xs font-bold text-navy-900">
                                      {m.label}
                                    </span>
                                    <span className="mt-0.5 text-[11px] text-slate-500">
                                      {m.sub}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor="name">Nome completo</Label>
                            <Input
                              id="name"
                              value={customerName}
                              onChange={(e) => setCustomerName(e.target.value)}
                              placeholder="Seu nome completo"
                              required
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor="email">E-mail</Label>
                            <Input
                              id="email"
                              type="email"
                              value={customerEmail}
                              onChange={(e) => setCustomerEmail(e.target.value)}
                              placeholder="seu@email.com"
                              required
                            />
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                              <Label htmlFor="cpf">CPF ou CNPJ (exigido pelo Asaas)</Label>
                              <Input
                                id="cpf"
                                value={customerCpf}
                                onChange={(e) => setCustomerCpf(e.target.value)}
                                placeholder="000.000.000-00"
                                required
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="phone">Telefone / WhatsApp</Label>
                              <Input
                                id="phone"
                                value={customerPhone}
                                onChange={(e) => setCustomerPhone(e.target.value)}
                                placeholder="(11) 99999-0000"
                              />
                            </div>
                          </div>

                          <Button type="submit" size="lg" className="w-full" disabled={creating}>
                            {creating
                              ? 'Gerando cobrança...'
                              : `Gerar Pagamento • ${formatBRL(info.pricing.amount)}`}
                            <ArrowRight className="h-4 w-4" />
                          </Button>
                        </form>
                      </CardContent>
                    </Card>
                  ) : (
                    <Card className="shadow-md">
                      <CardHeader>
                        <div className="flex items-center justify-between">
                          <CardTitle>Finalize seu Pagamento</CardTitle>
                          <Badge variant="warning">Aguardando confirmação</Badge>
                        </div>
                        <CardDescription>
                          Assim que o pagamento for identificado, esta página libera seu relatório
                          automaticamente.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-5">
                        {/* PIX QR Code / Copia e Cola */}
                        {(payment.billingType === 'PIX' || payment.pixPayload) && (
                          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-center">
                            {payment.pixQrCode ? (
                              <img
                                src={`data:image/png;base64,${payment.pixQrCode}`}
                                alt="QR Code PIX Asaas"
                                className="mx-auto h-48 w-48 rounded-xl border bg-white p-2"
                              />
                            ) : (
                              <div className="mx-auto flex h-36 w-36 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-violet-300 bg-white text-violet-700">
                                <QrCode className="h-14 w-14" />
                                <span className="mt-1 text-[11px] font-semibold">PIX Demo</span>
                              </div>
                            )}

                            {payment.pixPayload && (
                              <div className="mt-4 space-y-2 text-left">
                                <Label className="text-xs">Código PIX Copia e Cola</Label>
                                <div className="flex gap-2">
                                  <Input
                                    readOnly
                                    value={payment.pixPayload}
                                    className="font-mono text-xs"
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => copyPixPayload(payment.pixPayload!)}
                                  >
                                    <Copy className="h-4 w-4" />
                                    {copied ? 'Copiado!' : 'Copiar'}
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Asaas Hosted Invoice / Checkout URL */}
                        {payment.invoiceUrl && (
                          <Button size="lg" className="w-full" asChild>
                            <a
                              href={payment.invoiceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Abrir Checkout Seguro do Asaas
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          </Button>
                        )}

                        {/* Demo confirmation helper */}
                        {payment.isDemo && (
                          <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 space-y-3">
                            <p className="text-xs leading-relaxed text-violet-900">
                              <strong>Ambiente de Demonstração:</strong> Como nenhuma chave real
                              do Asaas está configurada, clique abaixo para simular a aprovação do
                              webhook e testar o desbloqueio imediato do relatório e PDF.
                            </p>
                            <Button
                              type="button"
                              size="lg"
                              className="w-full"
                              onClick={handleSimulateConfirm}
                              disabled={checking}
                            >
                              <Sparkles className="h-4 w-4" />
                              {checking ? 'Confirmando...' : 'Simular Pagamento Aprovado'}
                            </Button>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleCheckStatus}
                            disabled={checking}
                          >
                            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
                            Verificar status agora
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setPayment(null)}
                          >
                            Alterar forma de pagamento
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  )}
                </div>

                {/* Right: Order Summary */}
                <div className="lg:col-span-5">
                  <Card className="bg-navy-900 text-white border-navy-900 shadow-lg">
                    <CardContent className="p-6 space-y-5">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                          Resumo do Pedido
                        </p>
                        <h3 className="mt-1 text-lg font-bold">
                          Relatório Cognitivo Completo + PDF
                        </h3>
                        <p className="mt-1 text-xs text-slate-400">
                          Perfil identificado: {info.attempt.levelLabel}
                        </p>
                      </div>

                      <Separator className="bg-slate-800" />

                      <ul className="space-y-2.5 text-sm text-slate-300">
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-violet-400" />
                          Pontuação cognitiva ponderada (0 a 100)
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-violet-400" />
                          Gráficos radar e barras nas 5 categorias
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-violet-400" />
                          Desempenho por dificuldade, velocidade e exercícios
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-violet-400" />
                          Download imediato em PDF
                        </li>
                      </ul>

                      <Separator className="bg-slate-800" />

                      <div className="space-y-1.5">
                        {info.pricing.originalAmount > info.pricing.amount && (
                          <div className="flex justify-between text-xs text-slate-400">
                            <span>Preço regular</span>
                            <span className="line-through">
                              {formatBRL(info.pricing.originalAmount)}
                            </span>
                          </div>
                        )}
                        <div className="flex items-baseline justify-between">
                          <span className="text-sm font-semibold">Total a pagar</span>
                          <span className="font-display text-2xl font-extrabold text-white">
                            {formatBRL(info.pricing.amount)}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl bg-navy-800/90 p-3.5 text-xs text-slate-300 flex items-start gap-2.5">
                        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                        <span>
                          Pagamento único, sem assinatura recorrente. Transação protegida pela
                          infraestrutura Asaas.
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
