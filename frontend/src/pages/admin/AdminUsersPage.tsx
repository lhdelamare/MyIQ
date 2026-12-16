import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Search, Trash2 } from 'lucide-react';
import { AdminLayout } from '@/components/AdminLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { useAuth } from '@/context/AuthContext';
import { formatBRL, formatDateBR } from '@/lib/utils';

interface AdminUser {
  id: string;
  name: string;
  email: string;
  age: number | null;
  role: 'user' | 'admin';
  active: number;
  created_at: string;
  tests_count: number;
  paid_count: number;
  total_paid: number;
}

export function AdminUsersPage() {
  const { user: currentAdmin } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Reset password modal (regular users only)
  const [passModalOpen, setPassModalOpen] = useState(false);
  const [passTarget, setPassTarget] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passBusy, setPassBusy] = useState(false);
  const [passFeedback, setPassFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadUsers = () => {
    setLoading(true);
    apiRequest<{ users: AdminUser[] }>('/api/admin/users')
      .then((res) => setUsers(res.users))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const toggleActive = async (u: AdminUser) => {
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !u.active }),
      });
      loadUsers();
    } catch (err: any) {
      window.alert(err.message);
    }
  };

  const toggleRole = async (u: AdminUser) => {
    const nextRole = u.role === 'admin' ? 'user' : 'admin';
    if (!window.confirm(`Alterar perfil de ${u.name} para ${nextRole}?`)) return;
    await apiRequest(`/api/admin/users/${u.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: nextRole }),
    });
    loadUsers();
  };

  const handleDeleteUser = async (u: AdminUser) => {
    const ok = window.confirm(
      `Excluir permanentemente o usuário "${u.name}" (${u.email})?\n\nIsso também removerá todos os testes, resultados, PDFs e registros de pagamento vinculados a ele. Essa ação não pode ser desfeita.`
    );
    if (!ok) return;
    try {
      await apiRequest(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      loadUsers();
    } catch (err: any) {
      window.alert(err.message || 'Não foi possível excluir o usuário.');
    }
  };

  const openPasswordModal = (u: AdminUser) => {
    setPassTarget(u);
    setNewPassword('');
    setConfirmPassword('');
    setPassFeedback(null);
    setPassModalOpen(true);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passTarget) return;
    setPassFeedback(null);

    if (newPassword.length < 6) {
      setPassFeedback({ type: 'err', text: 'A nova senha deve ter pelo menos 6 caracteres.' });
      return;
    }
    if (newPassword.length > 100) {
      setPassFeedback({ type: 'err', text: 'A nova senha deve ter no máximo 100 caracteres.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassFeedback({ type: 'err', text: 'As senhas informadas não conferem.' });
      return;
    }

    setPassBusy(true);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/admin/users/${passTarget.id}/password`,
        {
          method: 'PUT',
          body: JSON.stringify({ newPassword }),
        }
      );
      setPassFeedback({ type: 'ok', text: res.message });
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setPassFeedback({ type: 'err', text: err.message || 'Erro ao alterar a senha.' });
    } finally {
      setPassBusy(false);
    }
  };

  const filtered = users.filter((u) => {
    const q = search.toLowerCase();
    return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  return (
    <AdminLayout
      title="Gerenciamento de Usuários"
      description="Visualize contas cadastradas, testes realizados, relatórios adquiridos e total pago."
    >
      <div className="space-y-4">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Buscar por nome ou e-mail..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <Card>
          <CardContent className="p-0">
            {loading ? (
              <div className="flex justify-center py-14">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>E-mail</TableHead>
                    <TableHead>Data de Cadastro</TableHead>
                    <TableHead>Testes</TableHead>
                    <TableHead>Relatórios</TableHead>
                    <TableHead>Total Pago</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-navy-900">{u.name}</span>
                          {u.role === 'admin' && <Badge variant="navy">admin</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">{u.email}</TableCell>
                      <TableCell className="text-xs">{formatDateBR(u.created_at)}</TableCell>
                      <TableCell className="font-medium">{u.tests_count}</TableCell>
                      <TableCell className="font-medium">{u.paid_count}</TableCell>
                      <TableCell className="font-semibold text-navy-900">
                        {formatBRL(u.total_paid || 0)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.active ? 'success' : 'destructive'}>
                          {u.active ? 'Ativo' : 'Inativo'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {u.role === 'user' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openPasswordModal(u)}
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              Alterar senha
                            </Button>
                          )}
                          <Button size="sm" variant="outline" onClick={() => toggleRole(u)}>
                            {u.role === 'admin' ? 'User' : 'Admin'}
                          </Button>
                          <Button
                            size="sm"
                            variant={u.active ? 'ghost' : 'default'}
                            onClick={() => toggleActive(u)}
                          >
                            {u.active ? 'Desativar' : 'Reativar'}
                          </Button>
                          {u.id !== currentAdmin?.id && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                              onClick={() => handleDeleteUser(u)}
                              title="Excluir usuário e pagamentos"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Excluir
                            </Button>
                          )}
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

      {/* Change Regular User Password Dialog */}
      <Dialog open={passModalOpen} onOpenChange={setPassModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-violet-600" />
              Alterar Senha do Usuário
            </DialogTitle>
            <DialogDescription>
              Defina uma nova senha para <strong>{passTarget?.name}</strong> ({passTarget?.email}).
              A senha será gravada de forma criptografada (bcrypt).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleResetPassword} noValidate className="space-y-4">
            {passFeedback && (
              <div
                className={`flex items-center gap-2 rounded-xl p-3 text-xs font-medium ${
                  passFeedback.type === 'ok'
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {passFeedback.type === 'ok' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{passFeedback.text}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="admin-new-pass">Nova senha</Label>
              <Input
                id="admin-new-pass"
                type="password"
                placeholder="Mínimo 6 caracteres"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="admin-confirm-pass">Confirmar nova senha</Label>
              <Input
                id="admin-confirm-pass"
                type="password"
                placeholder="Repita a nova senha"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setPassModalOpen(false)}>
                Fechar
              </Button>
              <Button type="submit" disabled={passBusy}>
                {passBusy ? 'Salvando...' : 'Salvar nova senha'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
