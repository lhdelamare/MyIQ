import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, LayoutDashboard, ShieldCheck, User, LogOut, Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { BrandLogo } from './BrandLogo';
import { Button } from './ui/button';

export function Layout({
  children,
  hideFooter = false,
}: {
  children: React.ReactNode;
  hideFooter?: boolean;
}) {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate('/');
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-navy-900">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="container flex h-16 items-center justify-between">
          <Link to="/" onClick={() => setMobileOpen(false)}>
            <BrandLogo />
          </Link>

          {/* Desktop nav */}
          <nav className="hidden items-center gap-6 md:flex">
            <Link
              to="/"
              className={`text-sm font-medium transition-colors ${
                location.pathname === '/' ? 'text-violet-700' : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              Início
            </Link>
            <Link
              to="/test"
              className={`text-sm font-medium transition-colors ${
                location.pathname === '/test'
                  ? 'text-violet-700'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              Fazer Avaliação
            </Link>
            {user && (
              <Link
                to="/dashboard"
                className={`text-sm font-medium transition-colors ${
                  location.pathname === '/dashboard'
                    ? 'text-violet-700'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                Minha Área
              </Link>
            )}
            {user?.role === 'admin' && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-700 hover:text-violet-800"
              >
                <ShieldCheck className="h-4 w-4" />
                Admin
              </Link>
            )}
          </nav>

          {/* Desktop actions */}
          <div className="hidden items-center gap-3 md:flex">
            {user ? (
              <>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/profile" className="gap-1.5">
                    <User className="h-4 w-4" />
                    <span className="max-w-[130px] truncate">{(user.name || 'Usuário').split(' ')[0]}</span>
                  </Link>
                </Button>
                <Button variant="outline" size="sm" onClick={handleLogout}>
                  <LogOut className="h-4 w-4" />
                  Sair
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/login">Entrar</Link>
                </Button>
                <Button size="sm" asChild>
                  <Link to="/test">
                    <Sparkles className="h-4 w-4" />
                    Iniciar Teste
                  </Link>
                </Button>
              </>
            )}
          </div>

          {/* Mobile menu button */}
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-navy-900 md:hidden"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Abrir menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile menu drawer */}
        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 pb-5 pt-3 shadow-lg md:hidden">
            <div className="flex flex-col space-y-2">
              <Link
                to="/"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-navy-900 hover:bg-slate-100"
              >
                Início
              </Link>
              <Link
                to="/test"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-navy-900 hover:bg-slate-100"
              >
                Fazer Avaliação
              </Link>
              {user ? (
                <>
                  <Link
                    to="/dashboard"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-navy-900 hover:bg-slate-100"
                  >
                    <LayoutDashboard className="h-4 w-4 text-violet-600" />
                    Minha Área
                  </Link>
                  <Link
                    to="/profile"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-navy-900 hover:bg-slate-100"
                  >
                    <User className="h-4 w-4 text-violet-600" />
                    Perfil
                  </Link>
                  {user.role === 'admin' && (
                    <Link
                      to="/admin"
                      onClick={() => setMobileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold text-violet-700 hover:bg-violet-50"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      Painel Administrativo
                    </Link>
                  )}
                  <Button variant="outline" className="mt-2 w-full justify-center" onClick={handleLogout}>
                    <LogOut className="h-4 w-4" />
                    Sair da conta
                  </Button>
                </>
              ) : (
                <div className="flex flex-col gap-2 pt-2">
                  <Button variant="outline" asChild onClick={() => setMobileOpen(false)}>
                    <Link to="/login">Entrar</Link>
                  </Button>
                  <Button asChild onClick={() => setMobileOpen(false)}>
                    <Link to="/register">Criar Conta</Link>
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Footer */}
      {!hideFooter && (
        <footer className="border-t border-slate-200 bg-navy-900 text-slate-300">
          <div className="container py-12">
            <div className="grid gap-8 md:grid-cols-3">
              <div className="space-y-3">
                <BrandLogo dark />
                <p className="text-sm leading-relaxed text-slate-400">
                  Plataforma digital de desafios de raciocínio lógico, reconhecimento de padrões e
                  pensamento analítico voltada ao autoconhecimento.
                </p>
              </div>
              <div>
                <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-white">
                  Navegação
                </h4>
                <ul className="space-y-2 text-sm text-slate-400">
                  <li>
                    <Link to="/test" className="hover:text-white">
                      Iniciar Avaliação
                    </Link>
                  </li>
                  <li>
                    <Link to="/dashboard" className="hover:text-white">
                      Área do Usuário
                    </Link>
                  </li>
                  <li>
                    <Link to="/login" className="hover:text-white">
                      Acessar Conta
                    </Link>
                  </li>
                </ul>
              </div>
              <div>
                <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-white">
                  Transparência & Legal
                </h4>
                <ul className="space-y-2 text-sm text-slate-400">
                  <li>
                    <Link to="/privacy" className="hover:text-white">
                      Política de Privacidade
                    </Link>
                  </li>
                  <li>
                    <Link to="/terms" className="hover:text-white">
                      Termos de Uso
                    </Link>
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-10 rounded-xl border border-slate-800 bg-navy-950/60 p-4 text-xs leading-relaxed text-slate-400">
              <strong className="text-slate-200">Aviso de Transparência:</strong> A avaliação
              IQ Test tem finalidade exclusivamente informativa, recreativa e de desenvolvimento
              pessoal. Não se trata de um teste de QI cientificamente validado, exame psicológico ou
              diagnóstico clínico.
            </div>

            <div className="mt-6 flex flex-col items-center justify-between gap-2 border-t border-slate-800 pt-6 text-xs text-slate-500 sm:flex-row">
              <span>© {new Date().getFullYear()} IQ Test. Todos os direitos reservados.</span>
              <span>Pagamentos processados com segurança via Asaas.</span>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
