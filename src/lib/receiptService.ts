import type {
  BillType,
  Category,
  PaymentMethod,
  TransactionStatus,
  TransactionType,
} from '../types/database';
import { addDaysISO, addMonthsISO, getTodayISO } from '../utils/dates';
import { roundMoney } from '../utils/format';
import type { PreparedReceiptFile } from './receiptImage';

export type ReceiptDocumentType =
  | 'receipt'
  | 'pix'
  | 'boleto'
  | 'card_slip'
  | 'utility_bill'
  | 'invoice_payment'
  | 'other';

export type ReceiptConfidence = 'high' | 'medium' | 'low';

export interface AnalyzedReceiptItem {
  name: string;
  quantity: number | null;
  unit_price: number | null;
  total_price: number;
  category_id: number | null;
}

export interface AnalyzedReceipt {
  document_type: ReceiptDocumentType;
  merchant: string;
  cnpj_or_cpf: string | null;
  description: string;
  amount: number;
  discount: number | null;
  date: string;
  paid_at: string | null;
  type: TransactionType;
  payment_method: PaymentMethod;
  payment_method_detail: string;
  installments: number | null;
  bill_type: BillType;
  is_recurring: boolean;
  status: TransactionStatus;
  is_invoice_payment: boolean;
  category_id: number | null;
  category_reasoning: string;
  confidence: ReceiptConfidence;
  warnings: string[];
  notes: string;
  items: AnalyzedReceiptItem[];
  model?: string;
  isDemoSample?: boolean;
}

export interface ReceiptSplitDraft {
  key: string;
  included: boolean;
  description: string;
  amountText: string;
  date: string;
  categoryId: string;
  billType: BillType;
  isRecurring: boolean;
  paymentMethod: PaymentMethod;
  status: TransactionStatus;
  notes: string;
  itemCount?: number;
}

export const DOCUMENT_TYPE_LABELS: Record<ReceiptDocumentType, string> = {
  receipt: 'Cupom / Nota Fiscal',
  pix: 'Comprovante PIX',
  boleto: 'Boleto Bancário',
  card_slip: 'Comprovante Cartão',
  utility_bill: 'Conta de Consumo',
  invoice_payment: 'Pagamento de Fatura',
  other: 'Comprovante Financeiro',
};

export const CONFIDENCE_META: Record<
  ReceiptConfidence,
  { label: string; badgeClass: string }
> = {
  high: {
    label: 'Alta confiança',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  medium: {
    label: 'Revisar detalhes',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  low: {
    label: 'Baixa nitidez — confira',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
  },
};

export class ReceiptAnalysisError extends Error {
  code?: string;
  status?: number;

  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = 'ReceiptAnalysisError';
    this.code = code;
    this.status = status;
  }
}

export async function analyzeReceiptDocument(
  prepared: PreparedReceiptFile,
  categories: Category[],
  accessToken: string,
  signal?: AbortSignal,
): Promise<AnalyzedReceipt> {
  const payload = {
    imageBase64: prepared.base64,
    mimeType: prepared.mimeType,
    fileName: prepared.fileName,
    todayISO: getTodayISO(),
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      bill_type: c.bill_type,
    })),
  };

  let res: Response;
  try {
    res = await fetch('/api/analyze-receipt', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ReceiptAnalysisError('Análise cancelada.', 'ABORTED');
    }
    throw new ReceiptAnalysisError(
      'Falha de conexão ao enviar a imagem. Verifique sua internet e tente novamente.',
      'NETWORK_ERROR',
    );
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    // Em `vite dev` puro (sem `netlify dev`), `/api/analyze-receipt` cai no index.html SPA.
    throw new ReceiptAnalysisError(
      'O endpoint de IA (/api/analyze-receipt) não está disponível neste servidor. Acesse o site publicado na Netlify ou rode localmente com `netlify dev`.',
      'ENDPOINT_UNAVAILABLE',
      res.status,
    );
  }

  const data = (await res.json()) as {
    receipt?: AnalyzedReceipt;
    error?: string;
    code?: string;
  };

  if (!res.ok || !data.receipt) {
    throw new ReceiptAnalysisError(
      data.error || 'Não foi possível extrair os dados da nota fiscal.',
      data.code,
      res.status,
    );
  }

  return data.receipt;
}

function formatAmountText(value: number): string {
  return roundMoney(value).toFixed(2).replace('.', ',');
}

/**
 * Agrupa itens extraídos por categoria para permitir dividir compras mistas
 * (ex: Mercado + Farmácia) mantendo a soma exata do valor líquido da nota.
 */
export function buildCategorySplitDrafts(
  receipt: AnalyzedReceipt,
  categories: Category[],
): ReceiptSplitDraft[] {
  if (receipt.items.length < 2 || receipt.is_invoice_payment || receipt.amount <= 0) {
    return [];
  }

  const catMap = new Map<number, Category>();
  for (const c of categories) catMap.set(c.id, c);

  const groups = new Map<string, { catId: number | null; rawSum: number; items: AnalyzedReceiptItem[] }>();
  for (const item of receipt.items) {
    const resolvedId = item.category_id ?? receipt.category_id ?? null;
    const key = resolvedId === null ? 'none' : String(resolvedId);
    const existing = groups.get(key);
    if (existing) {
      existing.rawSum += item.total_price;
      existing.items.push(item);
    } else {
      groups.set(key, { catId: resolvedId, rawSum: item.total_price, items: [item] });
    }
  }

  // Só oferece divisão por categoria quando há 2+ categorias diferentes
  if (groups.size < 2) return [];

  const entries = Array.from(groups.values()).sort((a, b) => b.rawSum - a.rawSum);
  const itemsRawTotal = entries.reduce((acc, g) => acc + g.rawSum, 0);
  if (itemsRawTotal <= 0) return [];

  // Distribui proporcionalmente descontos/acréscimos para bater exatamente com receipt.amount
  const targetCents = Math.round(receipt.amount * 100);
  const scaledCents = entries.map((g) => Math.max(1, Math.round((g.rawSum / itemsRawTotal) * targetCents)));
  const currentCents = scaledCents.reduce((a, b) => a + b, 0);
  const diffCents = targetCents - currentCents;
  if (diffCents !== 0 && scaledCents.length > 0) {
    scaledCents[0] = Math.max(1, scaledCents[0] + diffCents);
  }

  return entries.map((group, idx) => {
    const cat = group.catId !== null ? catMap.get(group.catId) : undefined;
    const amount = scaledCents[idx] / 100;
    const sampleNames = group.items
      .slice(0, 3)
      .map((i) => i.name)
      .join(', ');
    const more = group.items.length > 3 ? ` +${group.items.length - 3}` : '';
    const notesText = `${receipt.payment_method_detail} · Itens: ${sampleNames}${more}`.slice(0, 240);

    return {
      key: `cat-${group.catId ?? 'none'}-${idx}`,
      included: true,
      description: cat ? `${receipt.merchant} — ${cat.name}` : receipt.merchant,
      amountText: formatAmountText(amount),
      date: receipt.date,
      categoryId: group.catId !== null ? String(group.catId) : '',
      billType: cat?.bill_type ?? receipt.bill_type,
      isRecurring: false,
      paymentMethod: receipt.payment_method,
      status: receipt.status,
      notes: notesText,
      itemCount: group.items.length,
    };
  });
}

/**
 * Gera rascunhos mensais quando a IA detecta uma compra parcelada (ex: 3x no crédito),
 * colocando qualquer diferença de centavos na 1ª parcela.
 */
export function buildInstallmentDrafts(
  receipt: AnalyzedReceipt,
  installmentCount?: number,
): ReceiptSplitDraft[] {
  const count = installmentCount ?? receipt.installments ?? 0;
  if (count < 2 || count > 48 || receipt.amount <= 0 || receipt.is_invoice_payment) {
    return [];
  }

  const totalCents = Math.round(receipt.amount * 100);
  const baseCents = Math.floor(totalCents / count);
  const remainder = totalCents - baseCents * count;

  return Array.from({ length: count }, (_, idx) => {
    const parcelNum = idx + 1;
    const cents = idx === 0 ? baseCents + remainder : baseCents;
    const parcelDate = addMonthsISO(receipt.date, idx);
    const parcelLabel = `(${parcelNum}/${count})`;
    const baseDesc = receipt.description.slice(0, 140 - parcelLabel.length - 1).trim();

    return {
      key: `inst-${parcelNum}`,
      included: true,
      description: `${baseDesc} ${parcelLabel}`,
      amountText: formatAmountText(cents / 100),
      date: parcelDate,
      categoryId: receipt.category_id !== null ? String(receipt.category_id) : '',
      billType: 'variable',
      isRecurring: false,
      paymentMethod: receipt.payment_method,
      // 1ª parcela segue o status detectado; demais entram como pendentes para controle futuro
      status: idx === 0 ? receipt.status : 'pending',
      notes: `Parcela ${parcelNum} de ${count} · ${receipt.payment_method_detail}`.slice(0, 240),
    };
  });
}

export type DemoReceiptPreset = 'market_mixed' | 'pix' | 'utility_bill';

function findCategoryIdByName(
  categories: Category[],
  kind: TransactionType,
  patterns: string[],
): number | null {
  const lower = patterns.map((p) => p.toLowerCase());
  const found = categories.find(
    (c) => c.kind === kind && lower.some((p) => c.name.toLowerCase().includes(p)),
  );
  return found ? found.id : null;
}

/** Exemplos locais usados apenas no Modo Demo (sem consumir créditos de IA). */
export function buildDemoSampleReceipt(
  preset: DemoReceiptPreset,
  categories: Category[],
): AnalyzedReceipt {
  const today = getTodayISO();

  if (preset === 'pix') {
    const foodCat = findCategoryIdByName(categories, 'expense', ['alimenta', 'delivery', 'mercado']);
    return {
      document_type: 'pix',
      merchant: 'Padaria Bella Massa',
      cnpj_or_cpf: '12.345.678/0001-90',
      description: 'Padaria Bella Massa (Café e lanches)',
      amount: 46.5,
      discount: null,
      date: today,
      paid_at: today,
      type: 'expense',
      payment_method: 'checking',
      payment_method_detail: 'PIX enviado',
      installments: null,
      bill_type: 'variable',
      is_recurring: false,
      status: 'paid',
      is_invoice_payment: false,
      category_id: foodCat,
      category_reasoning: 'Comprovante PIX para padaria/alimentação.',
      confidence: 'high',
      warnings: ['Exemplo simulado do Modo Demo — entre com sua conta Supabase para ler fotos reais.'],
      notes: 'PIX enviado · CNPJ 12.345.678/0001-90',
      items: [],
      isDemoSample: true,
    };
  }

  if (preset === 'utility_bill') {
    const energyCat = findCategoryIdByName(categories, 'expense', ['energia', 'luz']);
    const dueDate = addDaysISO(today, 6);
    return {
      document_type: 'utility_bill',
      merchant: 'Energisa MS',
      cnpj_or_cpf: '15.413.826/0001-50',
      description: 'Energia Elétrica — Energisa',
      amount: 218.74,
      discount: null,
      date: dueDate,
      paid_at: null,
      type: 'expense',
      payment_method: 'checking',
      payment_method_detail: 'Boleto / Conta a vencer',
      installments: null,
      bill_type: 'fixed',
      is_recurring: true,
      status: 'pending',
      is_invoice_payment: false,
      category_id: energyCat,
      category_reasoning: 'Fatura de energia elétrica sem comprovante de quitação → marcada como pendente e fixa.',
      confidence: 'high',
      warnings: [
        'Exemplo simulado do Modo Demo — data preenchida com o vencimento do boleto.',
      ],
      notes: 'Conta mensal de energia · Ref. atual · A vencer',
      items: [],
      isDemoSample: true,
    };
  }

  // market_mixed (permite testar inclusive a divisão automática por categoria!)
  const marketCat = findCategoryIdByName(categories, 'expense', ['mercado']);
  const pharmacyCat = findCategoryIdByName(categories, 'expense', ['farm']);
  return {
    document_type: 'receipt',
    merchant: 'Supermercado Comper',
    cnpj_or_cpf: '03.420.926/0014-22',
    description: 'Compras no Supermercado Comper',
    amount: 242.8,
    discount: 12.2,
    date: today,
    paid_at: today,
    type: 'expense',
    payment_method: 'credit',
    payment_method_detail: 'Cartão de Crédito 2x',
    installments: 2,
    bill_type: 'variable',
    is_recurring: false,
    status: 'paid',
    is_invoice_payment: false,
    category_id: marketCat,
    category_reasoning: 'NFC-e de supermercado com itens de alimentação e 2 itens de farmácia/higiene.',
    confidence: 'high',
    warnings: [
      'Exemplo simulado do Modo Demo — desconto de R$ 12,20 já abatido do total.',
      'Compra detectada em 2x no crédito: você pode lançar o total ou dividir em parcelas.',
    ],
    notes: 'NFC-e · Crédito 2x · Desconto R$ 12,20 · 5 itens',
    items: [
      { name: 'Arroz Tipo 1 5kg', quantity: 1, unit_price: 29.9, total_price: 29.9, category_id: marketCat },
      { name: 'Filé de Peito de Frango 2kg', quantity: 2, unit_price: 24.5, total_price: 49.0, category_id: marketCat },
      { name: 'Azeite Extra Virgem 500ml', quantity: 1, unit_price: 44.9, total_price: 44.9, category_id: marketCat },
      { name: 'Hortifruti e Laticínios', quantity: 1, unit_price: 63.2, total_price: 63.2, category_id: marketCat },
      { name: 'Protetor Solar FPS 50', quantity: 1, unit_price: 68.0, total_price: 68.0, category_id: pharmacyCat ?? marketCat },
    ],
    isDemoSample: true,
  };
}
