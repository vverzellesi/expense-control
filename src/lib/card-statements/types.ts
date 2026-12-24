import type { SpendingSegment } from "@/lib/spending";
import type { forecastBills } from "@/lib/bill-forecast";

export type StatementKind = "previous" | "purchase" | "installment" | "fee" | "interest" | "credit" | "payment" | "advance";

export interface StatementItem {
  id: string | null;
  date: string | null;
  description: string;
  kind: StatementKind;
  category?: string;
  segment?: SpendingSegment;
  installment?: { current: number; total: number };
  recurringId?: string;
  installmentId?: string;
  refund?: boolean;
  outsideCycle?: boolean;
  pending?: boolean;
  /** Débitos positivos e créditos negativos. */
  cents: number;
}

/** Datas civis em São Paulo. null indica ausência de evidência, inclusive no saldo. */
export interface CardStatement {
  source: "bank" | "estimate";
  status: "open" | "closed" | "partial" | "paid";
  startDate: string | null;
  closingDate: string | null;
  dueDate: string;
  updatedAt: string | null;
  totalCents: number;
  paidCents: number | null;
  paidDate: string | null;
  balanceCents: number | null;
  differenceCents: number | null;
  items: StatementItem[];
  excluded: StatementItem[];
}

export interface CardStatementsResponse {
  previous?: { amounts: Record<SpendingSegment, number>; partial: boolean };
  forecast?: ReturnType<typeof forecastBills>;
  cards: string[];
  origin: string | null;
  statement: CardStatement | null;
  reason: "missing" | "unverified" | "no_cards" | null;
  shared: boolean;
  /** Mês do vencimento consultado. Sem mês na consulta, o da fatura aberta. */
  period?: { month: number; year: number };
  /** Há regra de ciclo cadastrada com vigência para este vencimento. */
  ruleRegistered?: boolean;
}

export interface CardRates {
  rotativoRateMonth: number | null;
  parcelamentoRate: number | null;
  cetAnual: number | null;
}

/** Linha do topo de Faturas. Cartões fora de uso vêm sem fatura. */
export interface CardLine {
  name: string;
  inUse: boolean;
  creditLimit: number | null;
  rates: CardRates;
  bill: {
    period: { month: number; year: number };
    status: CardStatement["status"] | null;
    source: CardStatement["source"] | null;
    totalCents: number | null;
    closingDate: string | null;
    dueDate: string | null;
  } | null;
}
