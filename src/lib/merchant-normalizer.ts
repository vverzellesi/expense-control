const KNOWN_PREFIXES = [
  /^IFD\*/i,
  /^PAG\*/i,
  /^PIX\s*(QR\s*-?\s*)?/i,
  /^MP\*/i,
  /^PAGAMENTO\*?/i,
  /^PG\*/i,
  /^CDB\*/i,
  /^COMPRA\s+NO\s+(DEBITO|CREDITO)\s*/i,
];

const INSTALLMENT_MARKERS = [
  /\s*[-–]?\s*\(?\s*\bPARC(?:ELA)?\b\.?\s*\d{1,2}\s*(?:[/\\]|DE)\s*\d{1,2}\s*\)?/i,
  /\s*\(\s*\d{1,2}\s*[/\\]\s*\d{1,2}\s*\)\s*$/,
  /\s+\d{1,2}\s*[/\\]\s*\d{1,2}\s*$/,
];

/** "Loja X - Parcela 3/12", "Loja X (3/12)" e "Loja X 3/12" viram "Loja X". */
export function stripInstallmentMarker(description: string): string {
  for (const marker of INSTALLMENT_MARKERS) {
    const stripped = description.replace(marker, "").trim();
    if (stripped && stripped !== description.trim()) return stripped.replace(/\s*[-–]\s*$/, "");
  }
  return description.trim();
}

// "ESTORNO DE COMPRA Loja X" pertence ao mesmo estabelecimento da compra.
const REFUND_PREFIX = /^(?:ESTORNO|DEVOLU[CÇ][AÃ]O|REEMBOLSO)\s*(?:DE\s+)?(?:COMPRA\s*)?[-–:*]?\s*/i;

export function normalizeMerchant(description: string, options: { isRefund?: boolean } = {}): string {
  let normalized = stripInstallmentMarker(description);
  if (options.isRefund) normalized = normalized.replace(REFUND_PREFIX, "");

  for (const prefix of KNOWN_PREFIXES) {
    normalized = normalized.replace(prefix, "");
  }

  normalized = normalized.trim();

  if (!normalized) {
    // Fallback to original description with title case
    return description
      .trim()
      .toLowerCase()
      .replace(/(?:^|\s)\S/g, (char) => char.toUpperCase());
  }

  // Title case: first letter of each word uppercase, rest lowercase
  normalized = normalized
    .toLowerCase()
    .replace(/(?:^|\s)\S/g, (char) => char.toUpperCase());

  return normalized;
}

export interface MerchantGroup {
  merchant: string;
  total: number;
  count: number;
  average: number;
  transactions: Array<{ id: string; description: string; amount: number; date: Date }>;
}

interface MerchantTransaction {
  id: string;
  description: string;
  amount: number;
  date: Date;
  /** Estorno reduz o total do estabelecimento e não conta como compra. */
  isRefund?: boolean;
}

export function groupByMerchant(
  transactions: MerchantTransaction[]
): MerchantGroup[] {
  const groups = new Map<string, MerchantGroup>();

  for (const { isRefund, ...tx } of transactions) {
    const merchant = normalizeMerchant(tx.description, { isRefund });
    const amount = isRefund ? -Math.abs(tx.amount) : Math.abs(tx.amount);
    const existing = groups.get(merchant);

    if (existing) {
      existing.total += amount;
      existing.count += isRefund ? 0 : 1;
      existing.transactions.push(tx);
    } else {
      groups.set(merchant, {
        merchant,
        total: amount,
        count: isRefund ? 0 : 1,
        average: 0,
        transactions: [tx],
      });
    }
  }

  const result = Array.from(groups.values());
  for (const group of result) {
    group.total = Math.round(group.total * 100) / 100;
    group.average = group.count > 0 ? group.total / group.count : 0;
  }

  return result.sort((a, b) => b.total - a.total);
}
