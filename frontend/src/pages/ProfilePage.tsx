import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Receipt,
  Save,
  Trash2,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { formatBRL, formatDateTimeBR } from '@/lib/utils';

interface UserPayment {
  id: string;
  result_id: string;
  billing_type: string;
  amount_cents: number;
  currency: string;
  status: string;
  paid_at: string | null;
  created_at: string;
  is_demo: number;
}

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [age, setAge] = useState(user?.age ? String(user.age) : '');
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passMsg, setPassMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingPass, setSavingPass] = useState(false);

  const [payments, setPayments] = useState<UserPayment[]>([]);

  // LGPD Account Deletion Dialog state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    apiRequest<{ user: any; payments: UserPayment[] }>('/api/auth/me')
      .then((res) => {
        setName(res.user.name || '');
        setAge(res.user.age ? String(res.user.age) : '');
        setPayments(res.payments || []);
      })
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: any }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          age: age ? Number(age) : null,
          cpf: user?.cpf || '',
          phone: user?.phone || '',
        }),
      });
      setUser(res.user);
      setProfileMsg({ type: 'ok', text: 'Nome atualizado com sucesso.' });
    } catch (err: any) {
      setProfileMsg({ type: 'err', text: err.message || 'Erro ao atualizar perfil.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    if (!currentPassword) {
      setPassMsg({ type: 'err', text: 'Informe sua senha atual.' });
      return;
    }
    if (newPassword.length < 6) {
      setPassMsg({ type: 'err', text: 'A nova senha deve ter pelo menos 6 caracteres.' });
      return;
    }
    if (newPassword.length > 100) {
      setPassMsg({ type: 'err', text: 'A nova senha deve ter no máximo 100 caracteres.' });
      return;
    }
    setSavingPass(true);
    try {
      await apiRequest('/api/auth/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setPassMsg({ type: 'ok', text: 'Senha alterada com sucesso.' });
    } catch (err: any) {
      setPassMsg({ type: 'err', text: err.message || 'Erro ao alterar senha.' });
    } finally {
      setSavingPass(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteConfirmed) {
      setDeleteError('Confirme que compreende a exclusão permanente da sua conta.');
      return;
    }

    setDeleteError('');
    setDeleting(true);
    try {
      await apiRequest('/api/auth/delete-account', {
        method: 'POST',
        body: JSON.stringify({
          password: deletePassword,
          reason: deleteReason,
        }),
      });
      setUser(null);
      setDeleteDialogOpen(false);
      navigate('/', { replace: true });
    } catch (err: any) {
      setDeleteError(err.message || 'Não foi possível concluir a exclusão.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout>
      <div className="container max-w-4xl py-8 sm:py-12 space-y-6">
        <div>
          <Badge className="mb-2">Minha Conta</Badge>
          <h1 className="text-2xl font-extrabold text-navy-900 sm:text-3xl">Perfil do Usuário</h1>
          <p className="mt-1 text-sm text-slate-600">
            Altere seu nome, atualize sua senha ou gerencie seus direitos de privacidade (LGPD).
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Name & Basic Info */}
          <Card>
            <CardHeader>
              <CardTitle>Dados da Conta</CardTitle>
              <CardDescription>Seu nome é exibido nos relatórios gerados em PDF.</CardDescription>
            </CardHeader>
            <CardContent>
              {profileMsg && (
                <div
                  className={`mb-4 flex items-center gap-2 rounded-xl p-3 text-xs font-medium ${
                    profileMsg.type === 'ok'
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  {profileMsg.type === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  {profileMsg.text}
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>E-mail</Label>
                  <Input value={user?.email || ''} disabled className="bg-slate-50" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="name">Nome completo</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="age">Idade (opcional)</Label>
                  <Input
                    id="age"
                    type="number"
                    min={13}
                    max={120}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="Ex.: 28"
                  />
                </div>
                <Button type="submit" disabled={savingProfile}>
                  <Save className="h-4 w-4" />
                  {savingProfile ? 'Salvando...' : 'Salvar Nome'}
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Change Password */}
          <Card>
            <CardHeader>
              <CardTitle>Alterar Senha</CardTitle>
              <CardDescription>Mantenha sua senha de acesso segura e atualizada.</CardDescription>
            </CardHeader>
            <CardContent>
              {passMsg && (
                <div
                  className={`mb-4 flex items-center gap-2 rounded-xl p-3 text-xs font-medium ${
                    passMsg.type === 'ok'
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  {passMsg.type === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  {passMsg.text}
                </div>
              )}

              <form onSubmit={handleChangePassword} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="currPass">Senha atual</Label>
                  <Input
                    id="currPass"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="newPass">Nova senha</Label>
                  <Input
                    id="newPass"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={6}
                    placeholder="Mínimo 6 caracteres"
                    required
                  />
                </div>
                <Button type="submit" variant="secondary" disabled={savingPass}>
                  <KeyRound className="h-4 w-4" />
                  {savingPass ? 'Atualizando...' : 'Atualizar Senha'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Payments History */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="h-5 w-5 text-violet-600" />
              Histórico de Pagamentos
            </CardTitle>
          </CardHeader>
          <CardContent>
            {payments.length === 0 ? (
              <p className="text-sm text-slate-500">Nenhum pagamento registrado até o momento.</p>
            ) : (
              <div className="space-y-2.5">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
                  >
                    <div>
                      <p className="text-sm font-bold text-navy-900">
                        Relatório Completo • {formatBRL(p.amount_cents / 100)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {p.billing_type} • {formatDateTimeBR(p.created_at)}{' '}
                        {p.is_demo ? '• (Demo)' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          p.status === 'paid'
                            ? 'success'
                            : p.status === 'pending'
                            ? 'warning'
                            : 'destructive'
                        }
                      >
                        {p.status === 'paid'
                          ? 'Confirmado'
                          : p.status === 'pending'
                          ? 'Pendente'
                          : p.status}
                      </Badge>
                      {p.status === 'paid' && (
                        <Button size="sm" variant="outline" asChild>
                          <Link to={`/reports/${p.result_id}`}>Abrir Relatório</Link>
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* LGPD Account & Personal Data Deletion Section */}
        <Card className="border-red-200/80 bg-red-50/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-red-800">
              <AlertTriangle className="h-5 w-5 text-red-600" />
              Exclusão de Conta e Dados Pessoais (LGPD)
            </CardTitle>
            <CardDescription className="text-slate-600">
              Você pode solicitar a exclusão permanente da sua conta e dos seus dados pessoais a
              qualquer momento.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs leading-relaxed text-slate-600">
              Ao confirmar a exclusão, seu perfil (nome, e-mail, idade, senha e arquivos PDF em
              cache) será removido permanentemente e sua sessão será encerrada. Em cumprimento às
              obrigações legais e fiscais brasileiras (LGPD, Art. 16, II), eventuais registros
              financeiros de pagamentos confirmados serão preservados exclusivamente de forma
              anonimizada (sem nome, e-mail ou CPF).
            </p>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setDeletePassword('');
                setDeleteReason('');
                setDeleteConfirmed(false);
                setDeleteError('');
                setDeleteDialogOpen(true);
              }}
            >
              <Trash2 className="h-4 w-4" />
              Solicitar Exclusão da Conta
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Confirm Account Deletion Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-red-700">Confirmar Exclusão da Conta</DialogTitle>
            <DialogDescription>
              Esta ação é irreversível. Seus dados pessoais serão removidos imediatamente e apenas
              registros financeiros anonimizados serão mantidos conforme exigência legal.
            </DialogDescription>
          </DialogHeader>

          {deleteError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {deleteError}
            </div>
          )}

          <form onSubmit={handleDeleteAccount} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="del-pass">Confirme sua senha atual</Label>
              <Input
                id="del-pass"
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="del-reason">Motivo (opcional)</Label>
              <Input
                id="del-reason"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Ex.: Não utilizo mais a plataforma"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={deleteConfirmed}
                onChange={(e) => setDeleteConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-red-600"
              />
              <span>
                Compreendo que minha conta e dados pessoais serão excluídos permanentemente e que
                registros financeiros anonimizados permanecem retidos por obrigação legal.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteDialogOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" variant="destructive" disabled={deleting}>
                {deleting ? 'Excluindo...' : 'Excluir minha conta'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
