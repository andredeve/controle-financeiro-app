import type { Category } from '../types/database';

export const CATEGORY_ICON_OPTIONS = [
  { id: 'home', label: 'Casa' },
  { id: 'wifi', label: 'Internet' },
  { id: 'zap', label: 'Energia' },
  { id: 'droplets', label: 'Água' },
  { id: 'smartphone', label: 'Telefone' },
  { id: 'shopping-cart', label: 'Mercado' },
  { id: 'utensils', label: 'Alimentação' },
  { id: 'car', label: 'Transporte' },
  { id: 'gamepad-2', label: 'Lazer' },
  { id: 'pill', label: 'Saúde' },
  { id: 'heart-pulse', label: 'Plano' },
  { id: 'graduation-cap', label: 'Educação' },
  { id: 'paw-print', label: 'Pet' },
  { id: 'shirt', label: 'Roupas' },
  { id: 'plane', label: 'Viagem' },
  { id: 'repeat', label: 'Assinatura' },
  { id: 'gift', label: 'Presentes' },
  { id: 'briefcase', label: 'Salário' },
  { id: 'laptop', label: 'Freelance' },
  { id: 'trending-up', label: 'Investimentos' },
  { id: 'wallet', label: 'Carteira' },
  { id: 'tag', label: 'Outros' },
] as const;

export const CATEGORY_COLOR_SWATCHES = [
  '#4f46e5',
  '#0284c7',
  '#0891b2',
  '#059669',
  '#16a34a',
  '#d97706',
  '#ea580c',
  '#e11d48',
  '#db2777',
  '#7c3aed',
  '#2563eb',
  '#64748b',
] as const;

/** Espelho exato do seed SQL em supabase/schema.sql (utilizado no Modo Demo). */
export const DEFAULT_CATEGORIES_SEED: Omit<Category, 'created_at'>[] = [
  // Contas Fixas
  { id: 1, user_id: null, name: 'Aluguel', kind: 'expense', bill_type: 'fixed', color: '#4f46e5', icon: 'home', is_default: true },
  { id: 2, user_id: null, name: 'Internet', kind: 'expense', bill_type: 'fixed', color: '#0284c7', icon: 'wifi', is_default: true },
  { id: 3, user_id: null, name: 'Energia Elétrica', kind: 'expense', bill_type: 'fixed', color: '#d97706', icon: 'zap', is_default: true },
  { id: 4, user_id: null, name: 'Água', kind: 'expense', bill_type: 'fixed', color: '#0891b2', icon: 'droplets', is_default: true },
  { id: 5, user_id: null, name: 'Telefone', kind: 'expense', bill_type: 'fixed', color: '#7c3aed', icon: 'smartphone', is_default: true },
  // Contas Variáveis
  { id: 6, user_id: null, name: 'Mercado', kind: 'expense', bill_type: 'variable', color: '#059669', icon: 'shopping-cart', is_default: true },
  { id: 7, user_id: null, name: 'Alimentação/Delivery', kind: 'expense', bill_type: 'variable', color: '#ea580c', icon: 'utensils', is_default: true },
  { id: 8, user_id: null, name: 'Transporte/Combustível', kind: 'expense', bill_type: 'variable', color: '#2563eb', icon: 'car', is_default: true },
  { id: 9, user_id: null, name: 'Lazer', kind: 'expense', bill_type: 'variable', color: '#db2777', icon: 'gamepad-2', is_default: true },
  { id: 10, user_id: null, name: 'Farmácia', kind: 'expense', bill_type: 'variable', color: '#e11d48', icon: 'pill', is_default: true },
  { id: 11, user_id: null, name: 'Outros', kind: 'expense', bill_type: 'variable', color: '#64748b', icon: 'tag', is_default: true },
  // Receitas
  { id: 12, user_id: null, name: 'Salário', kind: 'income', bill_type: 'fixed', color: '#059669', icon: 'briefcase', is_default: true },
  { id: 13, user_id: null, name: 'Freelance / Extra', kind: 'income', bill_type: 'variable', color: '#0d9488', icon: 'laptop', is_default: true },
  { id: 14, user_id: null, name: 'Investimentos', kind: 'income', bill_type: 'variable', color: '#16a34a', icon: 'trending-up', is_default: true },
  { id: 15, user_id: null, name: 'Outras Receitas', kind: 'income', bill_type: 'variable', color: '#10b981', icon: 'wallet', is_default: true },
];
