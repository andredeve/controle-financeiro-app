import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Clock,
  CreditCard,
  FileText,
  Layers,
  Loader2,
  Receipt,
  Repeat,
  RotateCcw,
  ScanLine,
  Sparkles,
  SwitchCamera,
  Upload,
  Wallet,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AppMode } from '../lib/financeService';
import {
  captureVideoFrameAsFile,
  formatFileSize,
  prepareReceiptFile,
  type PreparedReceiptFile,
} from '../lib/receiptImage';
import {
  analyzeReceiptDocument,
  buildCategorySplitDrafts,
  buildDemoSampleReceipt,
  buildInstallmentDrafts,
  CONFIDENCE_META,
  DOCUMENT_TYPE_LABELS,
  ReceiptAnalysisError,
  type AnalyzedReceipt,
  type DemoReceiptPreset,
  type ReceiptSplitDraft,
} from '../lib/receiptService';
import type {
  BillType,
  Category,
  PaymentMethod,
  TransactionInput,
  TransactionStatus,
  TransactionType,
} from '../types/database';
import { getTodayISO } from '../utils/dates';
import { formatBRL, formatDecimalInput, parseBRLInput, roundMoney } from '../utils/format';
import { Modal } from './Modal';

type ScannerStage = 'capture' | 'camera' | 'analyzing' | 'review';
type LaunchMode = 'single' | 'by_category' | 'installments';

interface ReceiptScannerModalProps {
  open: boolean;
  onClose: () => void;
  appMode: AppMode;
  categories: Category[];
  getAccessToken: () => Promise<string | null>;
  onConfirmTransactions: (items: TransactionInput[]) => Promise<void>;
  onSwitchToManual?: () => void;
  onRequestSignIn?: () => void;
}

const ACCEPTED_FILES =
  'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

export function ReceiptScannerModal({
  open,
  onClose,
  appMode,
  categories,
  getAccessToken,
  onConfirmTransactions,
  onSwitchToManual,
  onRequestSignIn,
}: ReceiptScannerModalProps) {
  const [stage, setStage] = useState<ScannerStage>('capture');
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [prepared, setPrepared] = useState<PreparedReceiptFile | null>(null);
  const [receipt, setReceipt] = useState<AnalyzedReceipt | null>(null);
  const [launchMode, setLaunchMode] = useState<LaunchMode>('single');
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [itemsExpanded, setItemsExpanded] = useState(false);
  const [saving, setSaving] = useState(false);

  // Estado da câmera ao vivo (WebRTC)
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Inputs ocultos (câmera nativa mobile + galeria/PDF)
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const filePickerInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  // Campos editáveis — modo Lançamento Único
  const [type, setType] = useState<TransactionType>('expense');
  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('checking');
  const [categoryId, setCategoryId] = useState('');
  const [billType, setBillType] = useState<BillType>('variable');
  const [isRecurring, setIsRecurring] = useState(false);
  const [status, setStatus] = useState<TransactionStatus>('paid');
  const [isInvoicePayment, setIsInvoicePayment] = useState(false);
  const [notes, setNotes] = useState('');

  // Campos editáveis — modo Divisão (por categoria ou parcelas)
  const [categoryDrafts, setCategoryDrafts] = useState<ReceiptSplitDraft[]>([]);
  const [installmentDrafts, setInstallmentDrafts] = useState<ReceiptSplitDraft[]>([]);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const revokePreview = useCallback(() => {
    if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = null;
  }, []);

  const cancelAnalysis = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const resetAll = useCallback(() => {
    cancelAnalysis();
    stopCameraStream();
    revokePreview();
    setPrepared(null);
    setReceipt(null);
    setCategoryDrafts([]);
    setInstallmentDrafts([]);
    setLaunchMode('single');
    setPreviewExpanded(false);
    setItemsExpanded(false);
    setDragActive(false);
    setError(null);
    setSaving(false);
    setStage('capture');
    if (nativeCameraInputRef.current) nativeCameraInputRef.current.value = '';
    if (filePickerInputRef.current) filePickerInputRef.current.value = '';
  }, [cancelAnalysis, revokePreview, stopCameraStream]);

  // Limpa recursos ao fechar ou desmontar
  useEffect(() => {
    if (!open) {
      resetAll();
    }
    return () => {
      cancelAnalysis();
      stopCameraStream();
      revokePreview();
    };
  }, [open, resetAll, cancelAnalysis, stopCameraStream, revokePreview]);

  const populateReview = useCallback(
    (extracted: AnalyzedReceipt) => {
      setReceipt(extracted);
      setIsInvoicePayment(extracted.is_invoice_payment);
      setType(extracted.is_invoice_payment ? 'expense' : extracted.type);
      setDescription(extracted.description);
      setAmountText(extracted.amount > 0 ? formatDecimalInput(extracted.amount) : '');
      setDate(extracted.date || getTodayISO());
      setPaymentMethod(extracted.is_invoice_payment ? 'checking' : extracted.payment_method);
      setCategoryId(
        !extracted.is_invoice_payment && extracted.category_id !== null
          ? String(extracted.category_id)
          : '',
      );
      setBillType(extracted.is_invoice_payment ? 'variable' : extracted.bill_type);
      setIsRecurring(
        !extracted.is_invoice_payment && extracted.bill_type === 'fixed' && extracted.is_recurring,
      );
      setStatus(extracted.is_invoice_payment ? 'paid' : extracted.status);
      setNotes(extracted.notes ?? '');

      const catSplits = buildCategorySplitDrafts(extracted, categories);
      const instSplits = buildInstallmentDrafts(extracted);
      setCategoryDrafts(catSplits);
      setInstallmentDrafts(instSplits);
      setLaunchMode('single');
      setItemsExpanded(false);
      setPreviewExpanded(false);
      setStage('review');
    },
    [categories],
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      setError(null);

      if (appMode === 'demo') {
        setError(
          'A leitura real de fotos com IA exige login na sua conta Supabase. Use um dos exemplos simulados abaixo ou entre com sua conta.',
        );
        return;
      }

      stopCameraStream();
      cancelAnalysis();
      revokePreview();

      let nextPrepared: PreparedReceiptFile;
      try {
        nextPrepared = await prepareReceiptFile(file);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Não foi possível preparar o arquivo.');
        setStage('capture');
        return;
      }

      previewUrlRef.current = nextPrepared.previewUrl;
      setPrepared(nextPrepared);
      setStage('analyzing');

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const token = await getAccessToken();
        if (!token) {
          throw new ReceiptAnalysisError(
            'Sua sessão do Supabase expirou. Faça login novamente para analisar notas com IA.',
            'UNAUTHORIZED',
            401,
          );
        }

        const extracted = await analyzeReceiptDocument(
          nextPrepared,
          categories,
          token,
          controller.signal,
        );
        populateReview(extracted);
      } catch (err) {
        if (err instanceof ReceiptAnalysisError && err.code === 'ABORTED') {
          setStage('capture');
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Erro ao analisar a nota fiscal. Tente tirar outra foto.',
        );
        setStage('capture');
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [appMode, cancelAnalysis, categories, getAccessToken, populateReview, revokePreview, stopCameraStream],
  );

  // Permite colar prints de comprovante PIX direto com Ctrl+V
  useEffect(() => {
    if (!open || stage !== 'capture') return;

    const handlePaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.kind === 'file') {
          const pastedFile = item.getAsFile();
          if (pastedFile) {
            event.preventDefault();
            void handleFileSelected(pastedFile);
            return;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, stage, handleFileSelected]);

  // Inicializa câmera ao vivo quando entra no stage `camera`
  const startLiveCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCameraStream();
      setError(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          'Câmera ao vivo indisponível neste navegador. Use "Tirar foto" ou selecione da galeria.',
        );
        setStage('capture');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
          setCameraReady(true);
        }
      } catch {
        setError(
          'Não foi possível acessar a câmera. Verifique a permissão do navegador ou use "Tirar foto".',
        );
        setStage('capture');
      }
    },
    [stopCameraStream],
  );

  useEffect(() => {
    if (open && stage === 'camera') {
      void startLiveCamera(facingMode);
    } else if (stage !== 'camera') {
      stopCameraStream();
    }
  }, [open, stage, facingMode, startLiveCamera, stopCameraStream]);

  async function handleCaptureFromVideo() {
    if (!videoRef.current) return;
    setError(null);
    try {
      const file = await captureVideoFrameAsFile(videoRef.current);
      await handleFileSelected(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível capturar a foto.');
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void handleFileSelected(file);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFileSelected(file);
    }
  }

  function handleRunDemoSample(preset: DemoReceiptPreset) {
    setError(null);
    revokePreview();
    setPrepared(null);
    const sample = buildDemoSampleReceipt(preset, categories);
    populateReview(sample);
  }

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.kind === type),
    [categories, type],
  );
  const fixedExpenseCats = useMemo(
    () => filteredCategories.filter((c) => c.bill_type === 'fixed'),
    [filteredCategories],
  );
  const variableExpenseCats = useMemo(
    () => filteredCategories.filter((c) => c.bill_type === 'variable'),
    [filteredCategories],
  );
  const categoryNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const activeSplitDrafts = launchMode === 'by_category' ? categoryDrafts : installmentDrafts;
  const setActiveSplitDrafts =
    launchMode === 'by_category' ? setCategoryDrafts : setInstallmentDrafts;

  const splitSummary = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const draft of activeSplitDrafts) {
      if (!draft.included) continue;
      count += 1;
      const val = parseBRLInput(draft.amountText);
      if (Number.isFinite(val) && val > 0) total += val;
    }
    const rounded = roundMoney(total);
    const diff = receipt ? roundMoney(rounded - receipt.amount) : 0;
    return { total: rounded, count, diff };
  }, [activeSplitDrafts, receipt]);

  function updateSplitDraft(key: string, patch: Partial<ReceiptSplitDraft>) {
    setActiveSplitDrafts((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  }

  function handleSingleTypeChange(nextType: TransactionType) {
    setType(nextType);
    if (nextType === 'income') {
      setIsInvoicePayment(false);
      setPaymentMethod('checking');
    }
    const matching = categories.find((c) => c.kind === nextType);
    setCategoryId(matching ? String(matching.id) : '');
    if (matching) {
      setBillType(matching.bill_type);
      setIsRecurring(matching.bill_type === 'fixed');
    }
  }

  function handleSingleCategoryChange(nextId: string) {
    setCategoryId(nextId);
    const chosen = categories.find((c) => String(c.id) === nextId);
    if (chosen && type === 'expense') {
      setBillType(chosen.bill_type);
      setIsRecurring(chosen.bill_type === 'fixed');
    }
  }

  function handleToggleInvoicePayment(checked: boolean) {
    setIsInvoicePayment(checked);
    if (checked) {
      setType('expense');
      setPaymentMethod('checking');
      setStatus('paid');
      setCategoryId('');
      setBillType('variable');
      setIsRecurring(false);
    }
  }

  async function handleConfirmSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const payloads: TransactionInput[] = [];

    if (launchMode === 'single') {
      const parsedAmount = parseBRLInput(amountText);
      if (!description.trim()) {
        setError('Informe uma descrição para o lançamento.');
        return;
      }
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        setError('Informe um valor válido maior que zero.');
        return;
      }
      if (!date) {
        setError('Selecione uma data válida.');
        return;
      }

      payloads.push({
        category_id: isInvoicePayment ? null : categoryId ? Number(categoryId) : null,
        description: description.trim().slice(0, 140),
        amount: parsedAmount,
        date,
        paid_at: status === 'paid' ? (receipt?.paid_at ?? date) : null,
        type: isInvoicePayment ? 'expense' : type,
        payment_method: isInvoicePayment ? 'checking' : paymentMethod,
        bill_type: isInvoicePayment ? 'variable' : billType,
        is_recurring: !isInvoicePayment && billType === 'fixed' ? isRecurring : false,
        status: isInvoicePayment ? 'paid' : status,
        is_invoice_payment: isInvoicePayment,
        notes: notes.trim().slice(0, 240) || null,
      });
    } else {
      const selected = activeSplitDrafts.filter((d) => d.included);
      if (selected.length === 0) {
        setError('Selecione pelo menos um item para lançar.');
        return;
      }
      for (const draft of selected) {
        const parsedAmount = parseBRLInput(draft.amountText);
        if (!draft.description.trim()) {
          setError('Todos os lançamentos selecionados precisam de descrição.');
          return;
        }
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
          setError(`Informe um valor maior que zero para "${draft.description}".`);
          return;
        }
        if (!draft.date) {
          setError(`Informe uma data válida para "${draft.description}".`);
          return;
        }

        payloads.push({
          category_id: draft.categoryId ? Number(draft.categoryId) : null,
          description: draft.description.trim().slice(0, 140),
          amount: parsedAmount,
          date: draft.date,
          paid_at: draft.status === 'paid' ? draft.date : null,
          type: receipt?.type ?? 'expense',
          payment_method: draft.paymentMethod,
          bill_type: draft.billType,
          is_recurring: draft.billType === 'fixed' ? draft.isRecurring : false,
          status: draft.status,
          is_invoice_payment: false,
          notes: draft.notes.trim().slice(0, 240) || null,
        });
      }
    }

    setSaving(true);
    try {
      await onConfirmTransactions(payloads);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar os lançamentos.');
    } finally {
      setSaving(false);
    }
  }

  const hasLiveCameraSupport =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const modalSubtitle =
    stage === 'capture'
      ? 'Tire foto ou envie cupom fiscal, comprovante PIX, cartão, boleto ou PDF.'
      : stage === 'camera'
        ? 'Centralize o documento em local bem iluminado e toque em capturar.'
        : stage === 'analyzing'
          ? 'Extraindo valor, data, pagamento, itens e categoria com IA...'
          : 'Revise os dados extraídos e ajuste qualquer detalhe antes de lançar.';

  const canSplitByCategory = categoryDrafts.length >= 2 && !isInvoicePayment;
  const canSplitInstallments = installmentDrafts.length >= 2 && !isInvoicePayment;
  const showModeSwitcher = canSplitByCategory || canSplitInstallments;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Escanear Nota ou Comprovante"
      subtitle={modalSubtitle}
      maxWidthClass="max-w-2xl"
    >
      {/* Inputs ocultos */}
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Tirar foto com a câmera do dispositivo"
      />
      <input
        ref={filePickerInputRef}
        type="file"
        accept={ACCEPTED_FILES}
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Selecionar foto ou PDF do dispositivo"
      />

      {error && (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span className="leading-snug font-medium">{error}</span>
        </div>
      )}

      {/* ETAPA 1: CAPTURA */}
      {stage === 'capture' && (
        <div className="space-y-4">
          {appMode === 'demo' && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-xs text-amber-900">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <p className="font-bold">Você está no Modo Demo local</p>
                  <p className="leading-relaxed text-amber-800">
                    Para proteger seus créditos de IA, a leitura real de fotos funciona quando você
                    entra na sua conta Supabase. Você já pode testar o fluxo completo com um exemplo:
                  </p>
                </div>
                {onRequestSignIn && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequestSignIn();
                    }}
                    className="shrink-0 rounded-xl bg-amber-900 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-amber-950"
                  >
                    Ir para login
                  </button>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleRunDemoSample('market_mixed')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 transition hover:bg-amber-100/70"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  Cupom Mercado + Farmácia (2x)
                </button>
                <button
                  type="button"
                  onClick={() => handleRunDemoSample('pix')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 transition hover:bg-amber-100/70"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  Comprovante PIX
                </button>
                <button
                  type="button"
                  onClick={() => handleRunDemoSample('utility_bill')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 transition hover:bg-amber-100/70"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  Conta de Energia
                </button>
              </div>
            </div>
          )}

          {/* Botões principais de câmera */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => nativeCameraInputRef.current?.click()}
              className="group flex items-center gap-3.5 rounded-2xl bg-slate-900 p-4 text-left text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99]"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-400/30 transition group-hover:scale-105">
                <Camera className="h-6 w-6" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold">Tirar foto agora</span>
                <span className="mt-0.5 block text-xs text-slate-300">
                  Abre a câmera traseira (ideal no celular)
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (appMode === 'demo') {
                  setError(
                    'A câmera ao vivo com análise IA exige login na conta Supabase. Teste um dos exemplos simulados acima.',
                  );
                  return;
                }
                setError(null);
                setStage('camera');
              }}
              disabled={!hasLiveCameraSupport}
              className="group flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-left text-slate-900 shadow-xs transition hover:border-emerald-300 hover:bg-emerald-50/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70 transition group-hover:scale-105">
                <ScanLine className="h-6 w-6" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold">Câmera ao vivo</span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  Visor com guia (webcam ou tablet)
                </span>
              </span>
            </button>
          </div>

          {/* Dropzone galeria / PDF / Ctrl+V */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => filePickerInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                filePickerInputRef.current?.click();
              }
            }}
            className={`flex flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-8 text-center transition ${
              dragActive
                ? 'border-emerald-500 bg-emerald-50/70'
                : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-slate-100/60'
            }`}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-slate-600 shadow-xs ring-1 ring-slate-200/80">
              <Upload className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-bold text-slate-900">
              Escolher da galeria, arrastar arquivo ou enviar PDF
            </p>
            <p className="mt-1 text-xs text-slate-500">
              JPG, PNG, WEBP, HEIC (otimização automática) ou PDF até 3,8 MB
            </p>
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-600">
              <ClipboardPaste className="h-3.5 w-3.5 text-emerald-600" />
              Dica: no computador, pressione <strong className="font-bold">Ctrl+V</strong> para colar
              um print de PIX
            </span>
          </div>

          {/* Documentos suportados */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
            <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />O que a IA identifica
              automaticamente
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-medium text-slate-700">
              {[
                'Cupom fiscal / NFC-e',
                'Comprovante PIX',
                'Maquininha (Crédito/Débito)',
                'Boletos e vencimentos',
                'Contas de luz, água e internet',
                'Parcelamento (Nx)',
                'Itens e divisão por categoria',
              ].map((label) => (
                <span
                  key={label}
                  className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
            {onSwitchToManual ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToManual();
                }}
                className="text-xs font-semibold text-slate-500 underline-offset-4 transition hover:text-slate-900 hover:underline"
              >
                Prefere digitar manualmente?
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* ETAPA 2: CÂMERA AO VIVO (WEBRTC) */}
      {stage === 'camera' && (
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-3xl bg-slate-950 ring-1 ring-slate-800">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="aspect-[3/4] max-h-[58dvh] w-full object-cover sm:aspect-[4/3]"
            />

            {/* Guia de enquadramento do recibo */}
            <div className="pointer-events-none absolute inset-6 sm:inset-8" aria-hidden="true">
              <span className="absolute top-0 left-0 h-7 w-7 rounded-tl-xl border-t-3 border-l-3 border-emerald-400" />
              <span className="absolute top-0 right-0 h-7 w-7 rounded-tr-xl border-t-3 border-r-3 border-emerald-400" />
              <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-xl border-b-3 border-l-3 border-emerald-400" />
              <span className="absolute right-0 bottom-0 h-7 w-7 rounded-br-xl border-r-3 border-b-3 border-emerald-400" />
            </div>

            {!cameraReady && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/75 text-sm font-semibold text-white">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
                Iniciando câmera...
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              title="Trocar câmera"
              className="absolute top-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/70 text-white backdrop-blur-xs transition hover:bg-slate-900"
              aria-label="Alternar câmera frontal/traseira"
            >
              <SwitchCamera className="h-5 w-5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                stopCameraStream();
                setStage('capture');
              }}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Voltar
            </button>
            <button
              type="button"
              disabled={!cameraReady}
              onClick={() => void handleCaptureFromVideo()}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50 sm:flex-none sm:px-8"
            >
              <Camera className="h-4 w-4" />
              Capturar e analisar
            </button>
          </div>
        </div>
      )}

      {/* ETAPA 3: ANALISANDO */}
      {stage === 'analyzing' && (
        <div className="flex flex-col items-center space-y-5 py-4 text-center">
          <div className="relative h-56 w-44 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
            {prepared?.previewUrl ? (
              <img
                src={prepared.previewUrl}
                alt="Pré-visualização do comprovante"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-slate-500">
                <FileText className="h-10 w-10 text-emerald-600" />
                <span className="line-clamp-2 text-[11px] font-semibold break-all">
                  {prepared?.fileName ?? 'Documento'}
                </span>
              </div>
            )}

            {/* Feixe de varredura animado */}
            <div
              className="animate-receipt-scan pointer-events-none absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-emerald-400/0 via-emerald-400/65 to-emerald-400/0"
              aria-hidden="true"
            />
            <div className="pointer-events-none absolute inset-0 ring-2 ring-emerald-500/30 ring-inset" />
          </div>

          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-2 text-base font-bold text-slate-900">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              Analisando comprovante com IA...
            </p>
            <p className="max-w-sm text-xs leading-relaxed text-slate-500">
              Lendo estabelecimento, valor líquido, data, forma de pagamento, parcelas, itens e
              melhor categoria da sua lista.
            </p>
            {prepared && (
              <p className="pt-1 text-[11px] font-medium text-slate-400">
                {prepared.wasCompressed
                  ? `Foto otimizada: ${formatFileSize(prepared.originalSize)} → ${formatFileSize(prepared.processedSize)}`
                  : `Tamanho enviado: ${formatFileSize(prepared.processedSize)}`}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              cancelAnalysis();
              setStage('capture');
            }}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
          >
            Cancelar análise
          </button>
        </div>
      )}

      {/* ETAPA 4: REVISÃO INTELIGENTE */}
      {stage === 'review' && receipt && (
        <form onSubmit={handleConfirmSubmit} className="space-y-4">
          {/* Cabeçalho com resumo da extração + miniatura clicável */}
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/80 p-3.5">
            <div className="flex items-start gap-3">
              {prepared?.previewUrl ? (
                <button
                  type="button"
                  onClick={() => setPreviewExpanded((v) => !v)}
                  className="group relative h-16 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
                  title={previewExpanded ? 'Recolher foto' : 'Ampliar foto da nota'}
                >
                  <img
                    src={prepared.previewUrl}
                    alt="Nota capturada"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-slate-900/40 text-white opacity-0 transition group-hover:opacity-100">
                    {previewExpanded ? (
                      <ZoomOut className="h-4 w-4" />
                    ) : (
                      <ZoomIn className="h-4 w-4" />
                    )}
                  </span>
                </button>
              ) : (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  {prepared?.isPdf ? (
                    <FileText className="h-5 w-5" />
                  ) : (
                    <Receipt className="h-5 w-5" />
                  )}
                </span>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold text-white">
                    <Sparkles className="h-2.5 w-2.5 text-emerald-400" />
                    {DOCUMENT_TYPE_LABELS[receipt.document_type]}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      CONFIDENCE_META[receipt.confidence].badgeClass
                    }`}
                  >
                    {CONFIDENCE_META[receipt.confidence].label}
                  </span>
                  {receipt.isDemoSample && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      Simulação Demo
                    </span>
                  )}
                </div>

                <p className="mt-1 truncate text-sm font-bold text-slate-900">{receipt.merchant}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                  <span>{receipt.payment_method_detail}</span>
                  {receipt.cnpj_or_cpf && (
                    <>
                      <span>·</span>
                      <span className="tabular-nums">{receipt.cnpj_or_cpf}</span>
                    </>
                  )}
                  {receipt.discount !== null && receipt.discount > 0 && (
                    <>
                      <span>·</span>
                      <span className="tabular-nums font-semibold text-emerald-700">
                        Desc. {formatBRL(receipt.discount)}
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>

            {previewExpanded && prepared?.previewUrl && (
              <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
                <img
                  src={prepared.previewUrl}
                  alt="Nota fiscal ampliada"
                  className="max-h-72 w-full object-contain"
                />
              </div>
            )}
          </div>

          {/* Alertas da IA */}
          {receipt.warnings.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
              <ul className="space-y-1">
                {receipt.warnings.map((warning, idx) => (
                  <li key={idx} className="flex items-start gap-2 leading-snug">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>{warning}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Alternador de modo inteligente (quando há múltiplas categorias ou parcelamento) */}
          {showModeSwitcher && (
            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Layers className="h-3.5 w-3.5 text-emerald-600" />
                Como deseja lançar esta nota?
              </span>
              <div className="flex flex-wrap gap-1.5 rounded-2xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setLaunchMode('single')}
                  className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    launchMode === 'single'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Lançamento único
                </button>
                {canSplitByCategory && (
                  <button
                    type="button"
                    onClick={() => setLaunchMode('by_category')}
                    className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      launchMode === 'by_category'
                        ? 'bg-white text-emerald-700 shadow-xs ring-1 ring-emerald-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Por categoria ({categoryDrafts.length})
                  </button>
                )}
                {canSplitInstallments && (
                  <button
                    type="button"
                    onClick={() => setLaunchMode('installments')}
                    className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      launchMode === 'installments'
                        ? 'bg-white text-indigo-700 shadow-xs ring-1 ring-indigo-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Parcelar ({installmentDrafts.length}x)
                  </button>
                )}
              </div>
            </div>
          )}

          {/* MODO A: LANÇAMENTO ÚNICO */}
          {launchMode === 'single' && (
            <div className="space-y-4">
              {receipt.document_type === 'invoice_payment' && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs font-semibold text-indigo-900">
                  <input
                    type="checkbox"
                    checked={isInvoicePayment}
                    onChange={(e) => handleToggleInvoicePayment(e.target.checked)}
                    className="h-4 w-4 rounded border-indigo-300 text-indigo-600"
                  />
                  <span>
                    Registrar como <strong>Pagamento de Fatura do Cartão</strong> (abate da Conta
                    Corrente e libera limite)
                  </span>
                </label>
              )}

              {!isInvoicePayment && (
                <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => handleSingleTypeChange('expense')}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2 text-sm font-semibold transition ${
                      type === 'expense'
                        ? 'bg-white text-rose-600 shadow-xs ring-1 ring-rose-100'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    Despesa
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSingleTypeChange('income')}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2 text-sm font-semibold transition ${
                      type === 'income'
                        ? 'bg-white text-emerald-600 shadow-xs ring-1 ring-emerald-100'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ArrowDownLeft className="h-4 w-4" />
                    Receita
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="scan-amount"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Valor total (R$)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-slate-400">
                      R$
                    </span>
                    <input
                      id="scan-amount"
                      type="text"
                      inputMode="decimal"
                      required
                      placeholder="0,00"
                      value={amountText}
                      onChange={(e) => setAmountText(e.target.value)}
                      className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-3.5 pl-10 text-base font-bold text-slate-900 transition outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="scan-date"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    {status === 'pending' ? 'Data de vencimento' : 'Data'}
                  </label>
                  <input
                    id="scan-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-slate-900 transition outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="scan-description"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Descrição
                </label>
                <input
                  id="scan-description"
                  type="text"
                  required
                  maxLength={140}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 transition outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
                />
              </div>

              {!isInvoicePayment && (
                <div>
                  <label
                    htmlFor="scan-category"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Categoria sugerida pela IA
                  </label>
                  <select
                    id="scan-category"
                    value={categoryId}
                    onChange={(e) => handleSingleCategoryChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-slate-900 transition outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
                  >
                    <option value="">Sem categoria</option>
                    {type === 'expense' ? (
                      <>
                        {fixedExpenseCats.length > 0 && (
                          <optgroup label="Contas Fixas">
                            {fixedExpenseCats.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {variableExpenseCats.length > 0 && (
                          <optgroup label="Contas Variáveis">
                            {variableExpenseCats.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    ) : (
                      filteredCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))
                    )}
                  </select>
                  {receipt.category_reasoning && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      <span className="font-semibold text-emerald-700">IA:</span>{' '}
                      {receipt.category_reasoning}
                    </p>
                  )}
                </div>
              )}

              {!isInvoicePayment && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Método
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('checking')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                          paymentMethod === 'checking'
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500/15'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Conta/PIX
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('credit')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                          paymentMethod === 'credit'
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-800 ring-2 ring-indigo-500/15'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Crédito
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Status
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setStatus('paid')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                          status === 'paid'
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500/15'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {type === 'income' ? 'Recebido' : 'Pago'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatus('pending')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                          status === 'pending'
                            ? 'border-amber-500 bg-amber-50 text-amber-800 ring-2 ring-amber-500/15'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Pendente
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {type === 'expense' && !isInvoicePayment && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-700">Conta:</span>
                    <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200">
                      <button
                        type="button"
                        onClick={() => {
                          setBillType('fixed');
                          setIsRecurring(true);
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                          billType === 'fixed'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Fixa
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBillType('variable');
                          setIsRecurring(false);
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                          billType === 'variable'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Variável
                      </button>
                    </div>
                  </div>

                  {billType === 'fixed' && (
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 select-none">
                      <input
                        type="checkbox"
                        checked={isRecurring}
                        onChange={(e) => setIsRecurring(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                      />
                      <Repeat className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Recorrente mensal</span>
                    </label>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="scan-notes"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Observações
                </label>
                <input
                  id="scan-notes"
                  type="text"
                  maxLength={240}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 transition outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
                />
              </div>
            </div>
          )}

          {/* MODO B: DIVISÃO POR CATEGORIA OU PARCELAS */}
          {launchMode !== 'single' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs">
                <span className="font-semibold text-slate-700">
                  {launchMode === 'by_category'
                    ? 'Agrupado automaticamente por categoria (descontos rateados):'
                    : '1ª parcela no mês atual; demais agendadas como pendentes:'}
                </span>
                <span
                  className={`tabular-nums font-bold ${
                    Math.abs(splitSummary.diff) < 0.01 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  Total: {formatBRL(splitSummary.total)}
                  {Math.abs(splitSummary.diff) >= 0.01 &&
                    ` (${splitSummary.diff > 0 ? '+' : ''}${formatBRL(splitSummary.diff)} vs nota)`}
                </span>
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {activeSplitDrafts.map((draft) => (
                  <div
                    key={draft.key}
                    className={`rounded-2xl border p-3 transition ${
                      draft.included
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-100 bg-slate-50 opacity-55'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={draft.included}
                        onChange={(e) =>
                          updateSplitDraft(draft.key, { included: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                        aria-label={`Incluir ${draft.description}`}
                      />
                      <input
                        type="text"
                        maxLength={140}
                        disabled={!draft.included}
                        value={draft.description}
                        onChange={(e) =>
                          updateSplitDraft(draft.key, { description: e.target.value })
                        }
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
                      />
                      <div className="relative w-28 shrink-0">
                        <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                          R$
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          disabled={!draft.included}
                          value={draft.amountText}
                          onChange={(e) =>
                            updateSplitDraft(draft.key, { amountText: e.target.value })
                          }
                          className="tabular-nums w-full rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pr-2 pl-7 text-xs font-bold text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
                        />
                      </div>
                    </div>

                    <div className="mt-2 grid grid-cols-1 gap-2 pl-6 sm:grid-cols-3">
                      <select
                        disabled={!draft.included}
                        value={draft.categoryId}
                        onChange={(e) => {
                          const cat = categories.find((c) => String(c.id) === e.target.value);
                          updateSplitDraft(draft.key, {
                            categoryId: e.target.value,
                            billType: cat?.bill_type ?? draft.billType,
                          });
                        }}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1 text-[11px] font-medium text-slate-800 outline-none focus:border-slate-900 focus:bg-white"
                      >
                        <option value="">Sem categoria</option>
                        {categories
                          .filter((c) => c.kind === (receipt.type ?? 'expense'))
                          .map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                      </select>

                      <input
                        type="date"
                        disabled={!draft.included}
                        value={draft.date}
                        onChange={(e) => updateSplitDraft(draft.key, { date: e.target.value })}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1 text-[11px] font-medium text-slate-800 outline-none focus:border-slate-900 focus:bg-white"
                      />

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!draft.included}
                          onClick={() =>
                            updateSplitDraft(draft.key, {
                              status: draft.status === 'paid' ? 'pending' : 'paid',
                            })
                          }
                          className={`flex-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                            draft.status === 'paid'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {draft.status === 'paid' ? 'Pago' : 'Pendente'}
                        </button>
                        {draft.itemCount !== undefined && (
                          <span className="shrink-0 text-[10px] font-medium text-slate-400">
                            {draft.itemCount} {draft.itemCount === 1 ? 'item' : 'itens'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Acordeão opcional de itens detectados na nota */}
          {receipt.items.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
              <button
                type="button"
                onClick={() => setItemsExpanded((v) => !v)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <span>Itens detectados na nota ({receipt.items.length})</span>
                {itemsExpanded ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>
              {itemsExpanded && (
                <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto border-t border-slate-100 px-3.5 py-1 text-xs">
                  {receipt.items.map((item, idx) => (
                    <li
                      key={`${item.name}-${idx}`}
                      className="flex items-center justify-between gap-2 py-1.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800">
                          {item.quantity && item.quantity !== 1 ? `${item.quantity}x ` : ''}
                          {item.name}
                        </p>
                        {item.category_id !== null && categoryNameMap.has(item.category_id) && (
                          <span className="text-[10px] text-slate-400">
                            {categoryNameMap.get(item.category_id)}
                          </span>
                        )}
                      </div>
                      <span className="tabular-nums shrink-0 font-semibold text-slate-900">
                        {formatBRL(item.total_price)}
                      </span>
                    </li>
                  ))}
                  {receipt.discount !== null && receipt.discount > 0 && (
                    <li className="flex items-center justify-between gap-2 py-1.5 text-emerald-700">
                      <span className="font-medium">Desconto aplicado</span>
                      <span className="tabular-nums font-semibold">
                        - {formatBRL(receipt.discount)}
                      </span>
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}

          {/* Rodapé de ações */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={resetAll}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Nova foto
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || (launchMode !== 'single' && splitSummary.count === 0)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {launchMode === 'single'
                  ? 'Confirmar e lançar'
                  : `Lançar ${splitSummary.count} ${splitSummary.count === 1 ? 'item' : 'itens'}`}
              </button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
