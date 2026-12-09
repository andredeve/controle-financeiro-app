import { useMemo, useState, type FormEvent } from 'react';
import { Loader2, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { CATEGORY_COLOR_SWATCHES, CATEGORY_ICON_OPTIONS } from '../constants/categories';
import type { BillType, Category, CategoryInput, CategoryKind, Transaction } from '../types/database';
import { CategoryIcon } from './CategoryIcon';
import { Modal } from './Modal';

interface CategoriesViewProps {
  categories: Category[];
  transactions: Transaction[];
  onCreateCategory: (payload: CategoryInput) => Promise<void>;
  onUpdateCategory: (id: number, payload: CategoryInput) => Promise<void>;
  onDeleteCategory: (id: number) => Promise<void>;
}

export function CategoriesView({
  categories,
  transactions,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
}: CategoriesViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [group, setGroup] = useState<'fixed' | 'variable' | 'income'>('variable');
  const [color, setColor] = useState<string>(CATEGORY_COLOR_SWATCHES[0]);
  const [icon, setIcon] = useState<string>('tag');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const usageCount = useMemo(() => {
    const counts = new Map<number, number>();
    for (const tx of transactions) {
      if (tx.category_id !== null) {
        counts.set(tx.category_id, (counts.get(tx.category_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [transactions]);

  const sections = useMemo(
    () => [
      {
        key: 'fixed' as const,
        title: 'Contas Fixas',
        subtitle: 'Despesas recorrentes do mês (Aluguel, Internet, Energia, Água, Telefone...)',
        items: categories.filter((c) => c.kind === 'expense' && c.bill_type === 'fixed'),
      },
      {
        key: 'variable' as const,
        title: 'Contas Variáveis',
        subtitle: 'Gastos do dia a dia e compras pontuais (Mercado, Delivery, Transporte, Lazer...)',
        items: categories.filter((c) => c.kind === 'expense' && c.bill_type === 'variable'),
      },
      {
        key: 'income' as const,
        title: 'Receitas',
        subtitle: 'Fontes de entrada para sua Conta Corrente',
        items: categories.filter((c) => c.kind === 'income'),
      },
    ],
    [categories],
  );

  function openCreate(defaultGroup: 'fixed' | 'variable' | 'income' = 'variable') {
    setEditing(null);
    setName('');
    setGroup(defaultGroup);
    setColor(
      defaultGroup === 'income'
        ? '#059669'
        : defaultGroup === 'fixed'
          ? '#4f46e5'
          : '#0284c7',
    );
    setIcon(defaultGroup === 'income' ? 'wallet' : defaultGroup === 'fixed' ? 'repeat' : 'tag');
    setError(null);
    setModalOpen(true);
  }

  function openEdit(cat: Category) {
    setEditing(cat);
    setName(cat.name);
    setGroup(cat.kind === 'income' ? 'income' : cat.bill_type);
    setColor(cat.color);
    setIcon(cat.icon);
    setError(null);
    setModalOpen(true);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Informe o nome da categoria.');
      return;
    }

    const kind: CategoryKind = group === 'income' ? 'income' : 'expense';
    const billType: BillType = group === 'fixed' ? 'fixed' : 'variable';

    setSubmitting(true);
    try {
      const payload: CategoryInput = {
        name: name.trim(),
        kind,
        bill_type: billType,
        color,
        icon,
      };
      if (editing) {
        await onUpdateCategory(editing.id, payload);
      } else {
        await onCreateCategory(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar categoria.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
            Categorias
          </h2>
          <p className="text-xs text-slate-500 sm:text-sm">
            Estrutura pré-cadastrada pronta para uso + suas categorias personalizadas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreate('variable')}
          className="inline-flex items-center gap-1.5 self-start rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          Nova Categoria
        </button>
      </div>

      {sections.map((section) => (
        <section
          key={section.key}
          className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {section.title}{' '}
                <span className="ml-1 text-xs font-medium text-slate-400">
                  ({section.items.length})
                </span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">{section.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => openCreate(section.key)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {section.items.map((cat) => {
              const count = usageCount.get(cat.id) ?? 0;
              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 px-3.5 py-3 transition hover:border-slate-300 hover:bg-white"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                      style={{ backgroundColor: cat.color }}
                    >
                      <CategoryIcon name={cat.icon} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{cat.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {count} {count === 1 ? 'lançamento' : 'lançamentos'}
                      </p>
                    </div>
                  </div>

                  {cat.is_default ? (
                    <span
                      title="Categoria padrão do sistema"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-200/70 px-2 py-1 text-[10px] font-semibold text-slate-600"
                    >
                      <Lock className="h-2.5 w-2.5" />
                      Padrão
                    </span>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(cat)}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        aria-label={`Editar ${cat.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {confirmDeleteId === cat.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            setConfirmDeleteId(null);
                            await onDeleteCategory(cat.id);
                          }}
                          onBlur={() => setConfirmDeleteId(null)}
                          className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-bold text-white"
                        >
                          Excluir
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(cat.id)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Excluir ${cat.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {/* Modal Criar / Editar Categoria */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar Categoria' : 'Nova Categoria'}
        subtitle="Personalize nome, grupo, cor e ícone."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Preview */}
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <span
              className="flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-xs"
              style={{ backgroundColor: color }}
            >
              <CategoryIcon name={icon} className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">
                {name.trim() || 'Prévia da categoria'}
              </p>
              <p className="text-xs text-slate-500">
                {group === 'fixed'
                  ? 'Despesa · Conta Fixa'
                  : group === 'variable'
                    ? 'Despesa · Conta Variável'
                    : 'Receita'}
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="cat-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Nome
            </label>
            <input
              id="cat-name"
              type="text"
              required
              autoFocus
              maxLength={60}
              placeholder="Ex: Condomínio, Academia, Petshop..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Grupo</span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['fixed', 'Conta Fixa'],
                  ['variable', 'Conta Variável'],
                  ['income', 'Receita'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setGroup(val)}
                  className={`rounded-xl border py-2 text-xs font-semibold transition ${
                    group === val
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Cor</span>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  className={`h-8 w-8 rounded-full transition ${
                    color === swatch
                      ? 'scale-110 ring-2 ring-slate-900 ring-offset-2'
                      : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch }}
                  aria-label={`Cor ${swatch}`}
                />
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Ícone</span>
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
              {CATEGORY_ICON_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIcon(opt.id)}
                  title={opt.label}
                  className={`flex h-9 w-full items-center justify-center rounded-xl border transition ${
                    icon === opt.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <CategoryIcon name={opt.id} className="h-4 w-4" />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? 'Salvar' : 'Criar categoria'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
