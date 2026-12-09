import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CreditCard,
  Database,
  Loader2,
  Lock,
  Mail,
  PlayCircle,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthScreenProps {
  onEnterDemo: () => void;
}

export function AuthScreen({ onEnterDemo }: AuthScreenProps) {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;

    setError(null);
    setInfo(null);
    setLoading(true);

    try {
      if (authMode === 'login') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          throw new Error(
            signInError.message === 'Invalid login credentials'
              ? 'E-mail ou senha incorretos.'
              : signInError.message,
          );
        }
      } else {
        if (password.length < 6) {
          throw new Error('A senha deve ter no mínimo 6 caracteres.');
        }
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpError) throw new Error(signUpError.message);

        if (!data.session) {
          setInfo(
            'Conta criada! Verifique sua caixa de entrada para confirmar o e-mail antes de entrar.',
          );
          setAuthMode('login');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível autenticar.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#f5f6f8] lg:grid lg:grid-cols-12">
      {/* Lado esquerdo: proposta de valor */}
      <aside className="relative flex flex-col justify-between overflow-hidden bg-slate-900 px-6 py-10 text-white sm:px-12 lg:col-span-5 lg:p-14">
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-indigo-500/15 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-400/30">
            <Wallet className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-white">CaixaClaro</span>
            <span className="block text-[11px] font-medium tracking-wide text-slate-400 uppercase">
              Finanças Pessoais
            </span>
          </div>
        </div>

        <div className="relative my-10 space-y-6 lg:my-0">
          <h1 className="text-2xl leading-tight font-extrabold tracking-tight text-white sm:text-3xl lg:text-4xl">
            Conta corrente e crédito{' '}
            <span className="text-emerald-400">no lugar certo</span>, sem sustos no fim do mês.
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-slate-300 sm:text-base">
            Acompanhe seu saldo real disponível, controle a fatura do cartão separadamente e dê
            baixa nas suas contas fixas e variáveis com um clique.
          </p>

          <ul className="space-y-3.5 pt-2 text-sm text-slate-200">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-emerald-400">
                <Wallet className="h-4 w-4" />
              </span>
              <span>
                <strong className="font-semibold text-white">Saldos separados:</strong> PIX,
                débito e dinheiro não se misturam com o limite do cartão.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-indigo-300">
                <CreditCard className="h-4 w-4" />
              </span>
              <span>
                <strong className="font-semibold text-white">Pagamento de fatura real:</strong>{' '}
                compras no crédito acumulam na fatura até você quitá-la.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-amber-300">
                <CalendarClock className="h-4 w-4" />
              </span>
              <span>
                <strong className="font-semibold text-white">Contas a pagar organizadas:</strong>{' '}
                alertas de vencidas, vencendo hoje e recorrência mensal.
              </span>
            </li>
          </ul>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Dados protegidos com Row Level Security (RLS) no Supabase.</span>
        </div>
      </aside>

      {/* Lado direito: login Supabase ou aviso de setup + Modo Demo */}
      <main className="flex flex-1 items-center justify-center p-6 sm:p-10 lg:col-span-7">
        <div className="w-full max-w-md space-y-6">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8">
            {isSupabaseConfigured ? (
              <>
                <div className="mb-6">
                  <div className="mb-4 inline-flex rounded-xl bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setError(null);
                        setInfo(null);
                      }}
                      className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                        authMode === 'login'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Entrar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('signup');
                        setError(null);
                        setInfo(null);
                      }}
                      className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                        authMode === 'signup'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Criar conta
                    </button>
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {authMode === 'login' ? 'Acesse seu painel' : 'Crie sua conta gratuita'}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {authMode === 'login'
                      ? 'Conectado ao Supabase com sincronização na nuvem.'
                      : 'Suas categorias padrão e saldos já estarão prontos no primeiro acesso.'}
                  </p>
                </div>

                {error && (
                  <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                    {error}
                  </div>
                )}

                {info && (
                  <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
                    {info}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="auth-email" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      E-mail
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="auth-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="voce@exemplo.com"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 transition outline-none focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Senha
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="auth-password"
                        type="password"
                        required
                        minLength={6}
                        autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 transition outline-none focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        {authMode === 'login' ? 'Entrar no CaixaClaro' : 'Criar minha conta'}
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-slate-200" />
                  <span className="text-xs font-medium text-slate-400">ou</span>
                  <div className="h-px flex-1 bg-slate-200" />
                </div>

                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  <PlayCircle className="h-4 w-4 text-emerald-600" />
                  Testar em Modo Demo (dados locais)
                </button>
              </>
            ) : (
              <div className="space-y-5">
                <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                  <Database className="h-3.5 w-3.5" />
                  Supabase ainda não configurado
                </div>

                <div>
                  <h2 className="text-xl font-bold text-slate-900">Pronto para testar agora</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    Explore todas as telas e regras de negócio no <strong>Modo Demo local</strong>{' '}
                    (salvo no navegador) ou configure suas chaves do Supabase para salvar na nuvem.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <PlayCircle className="h-4 w-4" />
                  Abrir em Modo Demo (com dados de exemplo)
                  <ArrowRight className="h-4 w-4" />
                </button>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">Para conectar ao Supabase:</p>
                  <ol className="mt-2 list-inside list-decimal space-y-1.5 leading-relaxed">
                    <li>
                      Execute <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800 ring-1 ring-slate-200">supabase/schema.sql</code> no SQL Editor do projeto.
                    </li>
                    <li>
                      Copie <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800 ring-1 ring-slate-200">.env.example</code> para <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800 ring-1 ring-slate-200">.env</code> (ou configure na Netlify):
                    </li>
                  </ol>
                  <pre className="mt-2.5 overflow-x-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
{`VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_ANON_KEY=sua-chave-publica`}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
