import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  AlertCircle,
  CalendarClock,
  Camera,
  LayoutDashboard,
  ListOrdered,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanLine,
  SlidersHorizontal,
  Tags,
  Wallet,
} from 'lucide-react';
import { AccountSettingsModal } from './components/AccountSettingsModal';
import { AuthScreen } from './components/AuthScreen';
import { BillsView } from './components/BillsView';
import { CategoriesView } from './components/CategoriesView';
import { DashboardView, type AppTab } from './components/DashboardView';
import { MonthSelector } from './components/MonthSelector';
import { PayInvoiceModal } from './components/PayInvoiceModal';
import { ReceiptScannerModal } from './components/ReceiptScannerModal';
import { SettleBillModal } from './components/SettleBillModal';
import { Toast, type ToastMessage } from './components/Toast';
import { TransactionModal, type TransactionModalPreset } from './components/TransactionModal';
import { TransactionsView } from './components/TransactionsView';
import {
  createCategory,
  createTransaction,
  createTransactionsBatch,
  deleteCategory,
  deleteTransaction,
  duplicateRecurringBillsToNextMonth,
  fetchFinanceSnapshot,
  payCreditInvoice,
  resetDemoData,
  settleBill,
  updateAccountSettings,
  updateCategory,
  updateTransaction,
  type AppMode,
  type FinanceSnapshot,
} from './lib/financeService';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type {
  AccountBalanceUpdate,
  CategoryInput,
  SettleBillPayload,
  Transaction,
  TransactionInput,
} from './types/database';
import { formatMonthLabel, getCurrentMonthKey, shiftMonthKey, toMonthKey } from './utils/dates';
import { computeMonthlySummary } from './utils/finance';

const DEMO_SESSION_KEY = 'caixaclaro_demo_active';

const TAB_TO_PATH: Record<AppTab, string> = {
  dashboard: '/',
  bills: '/contas',
  transactions: '/lancamentos',
  categories: '/categorias',
};

function pathToTab(pathname: string): AppTab {
  if (pathname.startsWith('/contas')) return 'bills';
  if (pathname.startsWith('/lancamentos')) return 'transactions';
  if (pathname.startsWith('/categorias')) return 'categories';
  return 'dashboard';
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [demoActive, setDemoActive] = useState(() => {
    try {
      return sessionStorage.getItem(DEMO_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<AppTab>(() => pathToTab(window.location.pathname));
  const [monthKey, setMonthKey] = useState<string>(() => getCurrentMonthKey());

  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modais
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txPreset, setTxPreset] = useState<TransactionModalPreset | null>(null);
  const [settlingBill, setSettlingBill] = useState<Transaction | null>(null);
  const [payInvoiceOpen, setPayInvoiceOpen] = useState(false);
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Toast
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((type: ToastMessage['type'], text: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), type, text });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Sincroniza histórico SPA (/ , /contas , /lancamentos , /categorias)
  const navigate = useCallback((tab: AppTab) => {
    setActiveTab(tab);
    const nextPath = TAB_TO_PATH[tab];
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ tab }, '', nextPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => setActiveTab(pathToTab(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Escuta sessão do Supabase Auth
  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setAuthReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        setDemoActive(false);
        try {
          sessionStorage.removeItem(DEMO_SESSION_KEY);
        } catch {
          // ignore
        }
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const appMode: AppMode | null = session ? 'supabase' : demoActive ? 'demo' : null;
  const userId = session?.user.id;

  const refreshData = useCallback(async () => {
    if (!appMode) {
      setSnapshot(null);
      return;
    }
    setLoadingData(true);
    setLoadError(null);
    try {
      const next = await fetchFinanceSnapshot(appMode, userId);
      setSnapshot(next);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Erro ao carregar dados financeiros.');
    } finally {
      setLoadingData(false);
    }
  }, [appMode, userId]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const summary = useMemo(() => {
    if (!snapshot) return null;
    return computeMonthlySummary(snapshot.account, snapshot.transactions, monthKey);
  }, [snapshot, monthKey]);

  function handleEnterDemo() {
    setDemoActive(true);
    try {
      sessionStorage.setItem(DEMO_SESSION_KEY, '1');
    } catch {
      // ignore
    }
    showToast('info', 'Modo Demo ativado — seus testes são salvos localmente no navegador.');
  }

  async function handleSignOut() {
    if (appMode === 'supabase' && supabase) {
      await supabase.auth.signOut();
      setSession(null);
    } else {
      setDemoActive(false);
      try {
        sessionStorage.removeItem(DEMO_SESSION_KEY);
      } catch {
        // ignore
      }
    }
    setSnapshot(null);
    setLoadError(null);
  }

  function handleResetDemo() {
    const fresh = resetDemoData();
    setSnapshot(fresh);
    setMonthKey(getCurrentMonthKey());
    showToast('info', 'Dados de exemplo restaurados.');
  }

  function openNewTransaction(preset?: TransactionModalPreset) {
    setEditingTx(null);
    setTxPreset(preset ?? null);
    setTxModalOpen(true);
  }

  function openEditTransaction(tx: Transaction) {
    setEditingTx(tx);
    setTxPreset(null);
    setTxModalOpen(true);
  }

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }, []);

  async function handleConfirmScannedTransactions(items: TransactionInput[]) {
    if (!appMode || items.length === 0) return;
    const next = await createTransactionsBatch(appMode, items, userId);
    setSnapshot(next);

    const primaryMonth = toMonthKey(items[0].date);
    if (primaryMonth && primaryMonth !== monthKey) {
      setMonthKey(primaryMonth);
    }

    if (items.length === 1) {
      const only = items[0];
      showToast(
        'success',
        only.is_invoice_payment
          ? 'Pagamento de fatura lançado via comprovante!'
          : only.status === 'paid'
            ? only.payment_method === 'credit'
              ? 'Compra da nota lançada na fatura do cartão.'
              : 'Comprovante lançado e Conta Corrente atualizada.'
            : 'Conta da nota agendada em Contas a Pagar.',
      );
    } else {
      showToast('success', `${items.length} lançamentos da nota registrados com sucesso!`);
    }
  }

  async function handleSaveTransaction(payload: TransactionInput, editingId?: number) {
    if (!appMode) return;
    const next = editingId
      ? await updateTransaction(appMode, editingId, payload, userId)
      : await createTransaction(appMode, payload, userId);
    setSnapshot(next);
    showToast(
      'success',
      editingId
        ? 'Lançamento atualizado e saldos recalculados.'
        : payload.status === 'paid'
          ? payload.payment_method === 'credit'
            ? 'Compra lançada na fatura do cartão.'
            : 'Lançamento registrado e Conta Corrente atualizada.'
          : 'Conta pendente agendada com sucesso.',
    );
  }

  async function handleDeleteTransaction(id: number) {
    if (!appMode) return;
    try {
      const next = await deleteTransaction(appMode, id, userId);
      setSnapshot(next);
      showToast('success', 'Lançamento excluído e saldos atualizados.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao excluir lançamento.');
    }
  }

  async function handleSettleBill(bill: Transaction, payload: SettleBillPayload) {
    if (!appMode || !snapshot) return;
    const next = await settleBill(appMode, bill, payload, snapshot.transactions, userId);
    setSnapshot(next);
    if (bill.type === 'income') {
      showToast('success', 'Recebimento confirmado na Conta Corrente!');
    } else {
      const originLabel =
        payload.payment_method === 'credit' ? 'Cartão de Crédito' : 'Conta Corrente';
      const nextMsg =
        payload.schedule_next_month && bill.bill_type === 'fixed' && bill.is_recurring
          ? ' Próximo mês agendado.'
          : '';
      showToast('success', `Baixa confirmada via ${originLabel}!${nextMsg}`);
    }
  }

  async function handleReopenBill(bill: Transaction) {
    if (!appMode) return;
    try {
      const next = await updateTransaction(
        appMode,
        bill.id,
        {
          category_id: bill.category_id,
          description: bill.description,
          amount: bill.amount,
          date: bill.date,
          paid_at: null,
          type: bill.type,
          payment_method: bill.payment_method,
          bill_type: bill.bill_type,
          is_recurring: bill.is_recurring,
          status: 'pending',
          is_invoice_payment: bill.is_invoice_payment,
          notes: bill.notes,
        },
        userId,
      );
      setSnapshot(next);
      showToast('info', 'Conta reaberta como pendente e saldo estornado.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao reabrir conta.');
    }
  }

  async function handleDuplicateRecurring(sourceMonthKey: string) {
    if (!appMode || !snapshot) return;
    try {
      const { snapshot: next, createdCount } = await duplicateRecurringBillsToNextMonth(
        appMode,
        sourceMonthKey,
        snapshot.transactions,
        userId,
      );
      setSnapshot(next);
      const nextLabel = formatMonthLabel(shiftMonthKey(sourceMonthKey, 1));
      if (createdCount === 0) {
        showToast('info', `Todas as contas fixas recorrentes já existem em ${nextLabel}.`);
      } else {
        showToast(
          'success',
          `${createdCount} ${createdCount === 1 ? 'conta fixa criada' : 'contas fixas criadas'} em ${nextLabel}.`,
        );
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao repetir contas fixas.');
    }
  }

  async function handlePayInvoice(amount: number, date: string, description: string) {
    if (!appMode) return;
    const next = await payCreditInvoice(appMode, amount, date, description, userId);
    setSnapshot(next);
    showToast('success', 'Fatura paga! Saldo da Conta Corrente e limite atualizados.');
  }

  async function handleSaveAccountSettings(payload: AccountBalanceUpdate) {
    if (!appMode) return;
    const next = await updateAccountSettings(appMode, payload, userId);
    setSnapshot(next);
    showToast('success', 'Saldos e limite do cartão atualizados.');
  }

  async function handleCreateCategory(payload: CategoryInput) {
    if (!appMode) return;
    const next = await createCategory(appMode, payload, userId);
    setSnapshot(next);
    showToast('success', `Categoria "${payload.name}" criada.`);
  }

  async function handleUpdateCategory(id: number, payload: CategoryInput) {
    if (!appMode) return;
    const next = await updateCategory(appMode, id, payload, userId);
    setSnapshot(next);
    showToast('success', `Categoria "${payload.name}" atualizada.`);
  }

  async function handleDeleteCategory(id: number) {
    if (!appMode) return;
    try {
      const next = await deleteCategory(appMode, id, userId);
      setSnapshot(next);
      showToast('success', 'Categoria removida.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao excluir categoria.');
    }
  }

  if (!authReady) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#f5f6f8]">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-semibold text-slate-700 shadow-xs">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          Carregando CaixaClaro...
        </div>
      </div>
    );
  }

  if (!appMode) {
    return (
      <>
        <AuthScreen onEnterDemo={handleEnterDemo} />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const pendingBadgeCount = summary
    ? summary.overdueCount + summary.dueTodayCount + summary.priorOverdueBillsCount
    : 0;

  const navItems: {
    id: AppTab;
    label: string;
    mobileLabel: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Início', icon: LayoutDashboard },
    {
      id: 'bills',
      label: 'Contas a Pagar',
      mobileLabel: 'A Pagar',
      icon: CalendarClock,
      badge: pendingBadgeCount,
    },
    { id: 'transactions', label: 'Lançamentos', mobileLabel: 'Extrato', icon: ListOrdered },
    { id: 'categories', label: 'Categorias', mobileLabel: 'Categ.', icon: Tags },
  ];

  const pageTitle =
    activeTab === 'dashboard'
      ? 'Visão Geral'
      : activeTab === 'bills'
        ? 'Contas a Pagar'
        : activeTab === 'transactions'
          ? 'Lançamentos'
          : 'Categorias';

  return (
    <div className="min-h-dvh bg-[#f5f6f8] lg:flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-slate-200/90 lg:bg-white lg:px-4 lg:py-6">
        <div className="space-y-6">
          {/* Logo */}
          <div className="flex items-center gap-3 px-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 shadow-xs">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-extrabold tracking-tight text-slate-900">
                CaixaClaro
              </span>
              <span className="block text-[11px] font-medium text-slate-400">
                Finanças Pessoais
              </span>
            </div>
          </div>

          {/* CTAs Primários */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => openNewTransaction()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              <Plus className="h-4 w-4 text-emerald-400" />
              Novo Lançamento
            </button>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs font-bold text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100/70"
            >
              <ScanLine className="h-4 w-4 text-emerald-600" />
              Escanear Nota (IA)
            </button>
          </div>

          {/* Navegação */}
          <nav aria-label="Menu principal" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-slate-900/5 text-slate-950 ring-1 ring-slate-200/80'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-4 w-4 ${isActive ? 'text-emerald-600' : 'text-slate-400'}`}
                    />
                    {item.label}
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Rodapé da sidebar */}
        <div className="space-y-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => setAccountSettingsOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
          >
            <SlidersHorizontal className="h-4 w-4 text-slate-400" />
            Saldos e Limite
          </button>

          {appMode === 'demo' && (
            <button
              type="button"
              onClick={handleResetDemo}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <RotateCcw className="h-4 w-4 text-slate-400" />
              Restaurar dados demo
            </button>
          )}

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      appMode === 'supabase' ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                  {appMode === 'supabase' ? 'Supabase Cloud' : 'Modo Demo Local'}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  {appMode === 'supabase' ? session?.user.email : 'Salvo neste navegador'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                title="Sair"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-slate-700"
                aria-label="Sair"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Área Principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar sticky */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#f5f6f8]/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              {/* Marca compacta no mobile */}
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 lg:hidden">
                <Wallet className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                  {pageTitle}
                </h1>
                {appMode === 'demo' && (
                  <span className="block text-[10px] font-semibold text-amber-700 lg:hidden">
                    Modo Demo · local
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {activeTab !== 'categories' && (
                <>
                  <div className="sm:hidden">
                    <MonthSelector monthKey={monthKey} onChange={setMonthKey} compact />
                  </div>
                  <div className="hidden sm:block">
                    <MonthSelector monthKey={monthKey} onChange={setMonthKey} />
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                title="Escanear nota ou comprovante"
                className="rounded-xl bg-emerald-600 p-2 text-white shadow-xs transition hover:bg-emerald-700 lg:hidden"
                aria-label="Escanear nota ou comprovante"
              >
                <Camera className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setAccountSettingsOpen(true)}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-xs transition hover:bg-slate-50 lg:hidden"
                aria-label="Configurar saldos e limite"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-xs transition hover:bg-slate-50 lg:hidden"
                aria-label="Sair"
              >
                <LogOut className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={refreshData}
                disabled={loadingData}
                title="Atualizar dados"
                className="hidden rounded-xl border border-slate-200 bg-white p-2 text-slate-500 shadow-xs transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 lg:inline-flex"
                aria-label="Atualizar dados"
              >
                <RefreshCw className={`h-4 w-4 ${loadingData ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </header>

        {/* Conteúdo */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-44 sm:px-6 lg:px-8 lg:pt-7 lg:pb-16">
          {loadError ? (
            <div className="mx-auto max-w-lg rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-xs">
              <AlertCircle className="mx-auto h-9 w-9 text-rose-500" />
              <h2 className="mt-3 text-base font-bold text-slate-900">
                Não foi possível carregar seus dados
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{loadError}</p>
              <div className="mt-4 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={refreshData}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Tentar novamente
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Voltar
                </button>
              </div>
            </div>
          ) : !snapshot || !summary ? (
            <div className="flex items-center justify-center py-24">
              <div className="flex items-center gap-2.5 text-sm font-medium text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
                Sincronizando saldos e lançamentos...
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  account={snapshot.account}
                  categories={snapshot.categories}
                  transactions={snapshot.transactions}
                  summary={summary}
                  monthKey={monthKey}
                  onNavigate={navigate}
                  onOpenNewTransaction={openNewTransaction}
                  onEditTransaction={openEditTransaction}
                  onSettleBill={setSettlingBill}
                  onOpenPayInvoice={() => setPayInvoiceOpen(true)}
                  onOpenAccountSettings={() => setAccountSettingsOpen(true)}
                />
              )}

              {activeTab === 'bills' && (
                <BillsView
                  categories={snapshot.categories}
                  transactions={snapshot.transactions}
                  summary={summary}
                  monthKey={monthKey}
                  onOpenNewTransaction={openNewTransaction}
                  onEditTransaction={openEditTransaction}
                  onDeleteTransaction={handleDeleteTransaction}
                  onSettleBill={setSettlingBill}
                  onReopenBill={handleReopenBill}
                  onDuplicateRecurring={handleDuplicateRecurring}
                />
              )}

              {activeTab === 'transactions' && (
                <TransactionsView
                  categories={snapshot.categories}
                  transactions={snapshot.transactions}
                  monthKey={monthKey}
                  onOpenNewTransaction={openNewTransaction}
                  onEditTransaction={openEditTransaction}
                  onDeleteTransaction={handleDeleteTransaction}
                  onSettleBill={setSettlingBill}
                />
              )}

              {activeTab === 'categories' && (
                <CategoriesView
                  categories={snapshot.categories}
                  transactions={snapshot.transactions}
                  onCreateCategory={handleCreateCategory}
                  onUpdateCategory={handleUpdateCategory}
                  onDeleteCategory={handleDeleteCategory}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Bottom Navigation Mobile flutuante (posicionada acima do selo da Netlify) */}
      <nav
        aria-label="Navegação inferior"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 px-3 lg:hidden"
      >
        <div className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 items-center rounded-2xl border border-slate-200/90 bg-white/95 px-1.5 py-2 shadow-lg shadow-slate-900/10 backdrop-blur-md">
          {navItems.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`relative flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold ${
                  isActive ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                      {item.badge}
                    </span>
                  )}
                </span>
                {item.mobileLabel}
              </button>
            );
          })}

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => openNewTransaction()}
              aria-label="Novo lançamento"
              className="-mt-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400 shadow-lg ring-4 ring-white transition active:scale-95"
            >
              <Plus className="h-6 w-6" />
            </button>
          </div>

          {navItems.slice(2).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold ${
                  isActive ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5" />
                {item.mobileLabel}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modais globais */}
      {snapshot && (
        <>
          <TransactionModal
            open={txModalOpen}
            onClose={() => setTxModalOpen(false)}
            categories={snapshot.categories}
            activeMonthKey={monthKey}
            editingTransaction={editingTx}
            preset={txPreset}
            onSubmit={handleSaveTransaction}
            onOpenScanner={() => {
              setTxModalOpen(false);
              setScannerOpen(true);
            }}
          />

          <ReceiptScannerModal
            open={scannerOpen}
            onClose={() => setScannerOpen(false)}
            appMode={appMode}
            categories={snapshot.categories}
            getAccessToken={getAccessToken}
            onConfirmTransactions={handleConfirmScannedTransactions}
            onSwitchToManual={() => openNewTransaction()}
            onRequestSignIn={() => void handleSignOut()}
          />

          <SettleBillModal
            bill={settlingBill}
            account={snapshot.account}
            onClose={() => setSettlingBill(null)}
            onConfirm={handleSettleBill}
          />

          <PayInvoiceModal
            open={payInvoiceOpen}
            onClose={() => setPayInvoiceOpen(false)}
            account={snapshot.account}
            activeMonthKey={monthKey}
            onConfirm={handlePayInvoice}
          />

          <AccountSettingsModal
            open={accountSettingsOpen}
            onClose={() => setAccountSettingsOpen(false)}
            account={snapshot.account}
            onSave={handleSaveAccountSettings}
          />
        </>
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
