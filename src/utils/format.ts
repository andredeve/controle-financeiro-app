const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compactFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formata número em Real brasileiro (ex: R$ 1.250,00). */
export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  // Evita "-R$ 0,00" por arredondamento de ponto flutuante
  const normalized = Math.abs(safe) < 0.005 ? 0 : safe;
  return brlFormatter.format(normalized);
}

/** Formata número para input de valor sem prefixo (ex: 1250,50). */
export function formatDecimalInput(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return compactFormatter.format(safe);
}

/**
 * Interpreta entradas de moeda no padrão BR ("1.250,50" ou "1250,50")
 * ou padrão US ("1250.50"). Retorna NaN se inválido.
 */
export function parseBRLInput(raw: string): number {
  const cleaned = raw.replace(/[R$\s]/g, '').trim();
  if (!cleaned) return Number.NaN;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  let normalized = cleaned;
  if (hasComma && hasDot) {
    // Decide pelo último separador encontrado
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = cleaned.replace(',', '.');
  } else if (hasDot) {
    // Se houver múltiplos pontos (ex: 1.000.000), trata como milhar
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      normalized = parts.join('');
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return Number.NaN;
  return Math.round(parsed * 100) / 100;
}

/** Arredonda para 2 casas decimais evitando ruído binário. */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Gera e baixa um arquivo CSV com BOM UTF-8 (compatível com Excel PT-BR). */
export function downloadCSV(filename: string, headers: string[], rows: string[][]): void {
  const escapeCell = (cell: string) => {
    const str = String(cell ?? '');
    if (/[;"\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(';'),
    ...rows.map((row) => row.map(escapeCell).join(';')),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
