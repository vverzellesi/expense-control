export type StatementKind = "previous" | "purchase" | "installment" | "fee" | "interest" | "credit" | "payment" | "advance";

export interface StatementItem {
  id: string | null;
  date: string | null;
  description: string;
  kind: StatementKind;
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
  cards: string[];
  origin: string | null;
  statement: CardStatement | null;
  reason: "missing" | "unverified" | "no_cards" | null;
  shared: boolean;
}
