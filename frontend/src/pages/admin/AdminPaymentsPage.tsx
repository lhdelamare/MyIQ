import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ExternalLink, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { AdminLayout } from '@/components/AdminLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiRequest } from '@/lib/api';
import { formatBRL, formatDateTimeBR } from '@/lib/utils';

interface AdminPayment {
  id: string;
  result_id: string;
  asaas_session_id: string;
  asaas_payment_id: string;
  billing_type: string;
  amount: number;
  status: 'pending' | 'paid' | 'failed' | 'refunded' | 'cancelled';
  user_name: string | null;
  customer_name: string;
  customer_email: string;
  is_demo: number;
  paid_at: string | null;
  created_at: string;
}

export function AdminPaymentsPage() {
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiRequest<{ payments: AdminPayment[] }>('/api/admin/payments')
      .then((res) => setPayments(res.payments))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const runAction = async (id: string, action: 'mark_paid' | 'refund' | 'sync_asaas') => {
    setBusyId(id);
    try {
      await apiRequest(`/api/admin/payments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      load();
    } catch (err: any) {
      window.alert(err.message || 'Erro ao executar ação.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePayment = async (p: AdminPayment) => {
    const ok = window.confirm(
      `Excluir permanentemente o registro de pagamento de "${p.user_name || p.customer_name || 'Sem nome'}" (${formatBRL(p.amount)})?\n\nSe não houver outro pagamento confirmado para este resultado, o relatório voltará a ficar bloqueado.`
    );
    if (!ok) return;
    setBusyId(p.id);
    try {
      await apiRequest(`/api/admin/payments/${p.id}`, { method: 'DELETE' });
      load();
    } catch (err: any) {
      window.alert(err.message || 'Erro ao excluir pagamento.');
    } finally {
      setBusyId(null);
    }
  };

  const filtered =
    statusFilter === 'all' ? payments : payments.filter((p) => p.status === statusFilter);

  return (
    <AdminLayout
      title="Gerenciamento de Pagamentos"
      description="Consulte usuário, resultado adquirido, valor, status, identificador do gateway e data do pagamento."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'all', label: `Todos (${payments.length})` },
            { key: 'paid', label: 'Pagos' },
            { key: 'pending', label: 'Pendentes' },
            { key: 'refunded', label: 'Estornados' },
          ].map((tab) => (
            <Button
              key={tab.key}
              size="sm"
              variant={statusFilter === tab.key ? 'default' : 'outline'}
              onClick={() => setStatusFilter(tab.key)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        <Card>
          <CardContent className="p-0">
            {loading ? (
              <div className="flex justify-center py-14">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Nenhum pagamento registrado.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Usuário</TableHead>
                    <TableHead>Resultado Adquirido</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Identificador (Asaas)</TableHead>
                    <TableHead>Data do Pagamento</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <p className="font-semibold text-navy-900">
                          {p.user_name || p.customer_name || 'Sem nome'}
                        </p>
                        <p className="text-xs text-slate-500">{p.customer_email || '—'}</p>
                      </TableCell>
                      <TableCell>
                        <Link
                          to={`/reports/${p.result_id}`}
                          className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-violet-700 hover:underline"
                        >
                          #{p.result_id.slice(0, 8)}
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </TableCell>
                      <TableCell className="font-semibold text-navy-900">
                        {formatBRL(p.amount)}
                        <span className="block text-[10px] font-normal text-slate-400">
                          {p.billing_type}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            p.status === 'paid'
                              ? 'success'
                              : p.status === 'pending'
                              ? 'warning'
                              : 'destructive'
                          }
                        >
                          {p.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        <span className="block">{p.asaas_payment_id || '-'}</span>
                        {p.is_demo === 1 && (
                          <Badge variant="outline" className="mt-0.5 text-[10px]">
                            Modo Demo
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {p.paid_at ? formatDateTimeBR(p.paid_at) : 'Aguardando'}
                        <span className="block text-[10px] text-slate-400">
                          Criado: {formatDateTimeBR(p.created_at)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex gap-1.5">
                          {p.status !== 'paid' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === p.id}
                              onClick={() => runAction(p.id, 'mark_paid')}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Confirmar
                            </Button>
                          )}
                          {!p.is_demo && p.status === 'pending' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busyId === p.id}
                              onClick={() => runAction(p.id, 'sync_asaas')}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Sync
                            </Button>
                          )}
                          {p.status === 'paid' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                              disabled={busyId === p.id}
                              onClick={() => runAction(p.id, 'refund')}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Estornar
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            disabled={busyId === p.id}
                            onClick={() => handleDeletePayment(p)}
                            title="Excluir registro de pagamento"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Excluir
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
    </AdminLayout>
  );
}
