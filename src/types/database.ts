export type TransactionType = 'income' | 'expense';
export type PaymentMethod = 'checking' | 'credit';
export type BillType = 'fixed' | 'variable';
export type TransactionStatus = 'paid' | 'pending';
export type CategoryKind = 'expense' | 'income';

export interface AccountBalance {
  id: number;
  user_id: string;
  checking_initial_balance: number;
  checking_balance: number;
  credit_limit: number;
  credit_used: number;
  credit_closing_day: number;
  credit_due_day: number;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: number;
  user_id: string | null;
  name: string;
  kind: CategoryKind;
  bill_type: BillType;
  color: string;
  icon: string;
  is_default: boolean;
  created_at: string;
}

export interface Transaction {
  id: number;
  user_id: string;
  category_id: number | null;
  description: string;
  amount: number;
  /** Formato YYYY-MM-DD (data do lançamento / vencimento) */
  date: string;
  /** Formato YYYY-MM-DD (preenchida quando status === 'paid') */
  paid_at: string | null;
  type: TransactionType;
  payment_method: PaymentMethod;
  bill_type: BillType;
  is_recurring: boolean;
  status: TransactionStatus;
  is_invoice_payment: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface TransactionInput {
  category_id: number | null;
  description: string;
  amount: number;
  date: string;
  paid_at?: string | null;
  type: TransactionType;
  payment_method: PaymentMethod;
  bill_type: BillType;
  is_recurring: boolean;
  status: TransactionStatus;
  is_invoice_payment?: boolean;
  notes?: string | null;
}

export interface AccountBalanceUpdate {
  checking_initial_balance: number;
  credit_limit: number;
  credit_closing_day: number;
  credit_due_day: number;
}

export interface CategoryInput {
  name: string;
  kind: CategoryKind;
  bill_type: BillType;
  color: string;
  icon: string;
}

export interface SettleBillPayload {
  payment_method: PaymentMethod;
  paid_at: string;
  amount: number;
  schedule_next_month: boolean;
}

export interface Database {
  public: {
    Tables: {
      accounts_balance: {
        Row: AccountBalance;
        Insert: {
          user_id: string;
          checking_initial_balance?: number;
          checking_balance?: number;
          credit_limit?: number;
          credit_used?: number;
          credit_closing_day?: number;
          credit_due_day?: number;
        };
        Update: {
          checking_initial_balance?: number;
          credit_limit?: number;
          credit_closing_day?: number;
          credit_due_day?: number;
        };
        Relationships: [];
      };
      categories: {
        Row: Category;
        Insert: {
          user_id?: string | null;
          name: string;
          kind: CategoryKind;
          bill_type?: BillType;
          color?: string;
          icon?: string;
          is_default?: boolean;
        };
        Update: {
          name?: string;
          kind?: CategoryKind;
          bill_type?: BillType;
          color?: string;
          icon?: string;
        };
        Relationships: [];
      };
      transactions: {
        Row: Transaction;
        Insert: {
          user_id: string;
          category_id?: number | null;
          description: string;
          amount: number;
          date: string;
          paid_at?: string | null;
          type: TransactionType;
          payment_method: PaymentMethod;
          bill_type?: BillType;
          is_recurring?: boolean;
          status?: TransactionStatus;
          is_invoice_payment?: boolean;
          notes?: string | null;
        };
        Update: {
          category_id?: number | null;
          description?: string;
          amount?: number;
          date?: string;
          paid_at?: string | null;
          type?: TransactionType;
          payment_method?: PaymentMethod;
          bill_type?: BillType;
          is_recurring?: boolean;
          status?: TransactionStatus;
          is_invoice_payment?: boolean;
          notes?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'transactions_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
