/**
 * Regras de gasto do app. Toda tela que mostra gasto deve partir daqui, para que o
 * mesmo mês tenha o mesmo total em qualquer lugar. Módulo sem acesso a banco: quem
 * busca os dados é `spending-data.ts`.
 *
 * REGRA DA DATA. O gasto conta na data da compra, com cada parcela no seu mês
 * (Transaction.date). Saída de caixa é outra visão e não é tratada aqui.
 *
 * O QUE ENTRA. Despesas (EXPENSE), menos estornos. Transferências e movimentações
 * ligadas a investimento ficam de fora.
 *
 * ESTORNO. É gravado como INCOME, mas reduz o gasto da própria categoria na data do
 * estorno e não conta como renda. Pode deixar uma categoria, ou o mês, negativo.
 *
 * PAGAMENTO DE FATURA (BillPayment). As compras da fatura já contam nas suas datas:
 * - pagamento e saldo rolado (ou parcelado) não são consumo novo e saem do total;
 * - os juros são custo de dívida, no mês em que são cobrados;
 * - se a fatura tem valor que não aparece como compra no banco, o pagamento é a única
 *   evidência desse gasto. A parte sem detalhe fica no total (primeiro no pagamento,
 *   o restante no saldo rolado) e a resposta sinaliza em `billEvidence`.
 * - despesa que cita só o nome de um cartão da pessoa, como "Fatura <cartão>", segue a
 *   mesma regra, com as compras da última fatura fechada antes do pagamento.
 * Parte sem detalhe = total da fatura − saldo vindo de faturas anteriores − compras
 * gravadas no ciclo do cartão.
 *
 * PARTES DO GASTO. Cada valor cai em uma só parte, nesta precedência:
 * custo de dívida > parcela herdada > fixa > gasto corrente. Parcela herdada é a de
 * compra feita em mês anterior (inclui principal de fatura rolada sem detalhe); a
 * primeira parcela é gasto corrente.
 *
 * Os valores são arredondados para centavos por lançamento e somados em centavos.
 */
import { namedBillCard } from "./card-bill";
import { isCarryoverTransaction } from "./carryover-detector";
import { UNCATEGORIZED_COLOR, UNCATEGORIZED_ID, UNCATEGORIZED_NAME } from "./constants";
import { getBillCycle, hasEffectiveChange, monthKey, type CycleHistory } from "./card-cycle";
import { isRefundDescription } from "./pluggy/rules";

export interface SpendingTransaction {
  id: string;
  description: string;
  amount: number;
  date: Date;
  type: string;
  origin: string;
  categoryId: string | null;
  category?: { name: string; color: string } | null;
  isFixed?: boolean;
  isInstallment?: boolean;
  installmentId?: string | null;
  currentInstallment?: number | null;
  totalInstallments?: number | null;
  recurringExpenseId?: string | null;
  installment?: { startDate: Date; totalInstallments: number } | null;
  investmentTransaction?: { id: string } | null;
  pluggyLinks?: Array<{
    creditKind: string | null;
    sourceStatus?: string;
    disposition?: string;
    billId?: string | null;
  }>;
}

/** Um mesmo lançamento pode conservar vínculos de sincronizações anteriores. */
export function isPendingCardEntry(tx: SpendingTransaction): boolean {
  const active = (tx.pluggyLinks ?? []).filter(
    (link) => !link.disposition || ["created", "adopted", "pending"].includes(link.disposition)
  );
  return active.some((link) => link.sourceStatus === "PENDING") &&
    !active.some((link) => link.sourceStatus === "POSTED");
}

export interface BillPaymentRecord {
  billMonth: number;
  billYear: number;
  origin: string;
  totalBillAmount: number;
  amountPaid: number;
  amountCarried: number;
  paymentType: string;
  interestAmount?: number | null;
  entryTransactionId?: string | null;
  carryoverTransactionId?: string | null;
  linkedTransactionId?: string | null;
  installmentId?: string | null;
  installment?: { totalInstallments: number } | null;
}

export interface CardOrigin {
  name: string;
  type: string;
  billingCycleDay: number | null;
  dueDateDay?: number | null;
  cycleHistory?: CycleHistory;
}

export type SpendingSegment = "current" | "fixed" | "inheritedInstallments" | "debtCost";

export interface LedgerEntry {
  transaction: SpendingTransaction;
  /** Em reais. Gasto e renda são positivos; estorno é negativo. */
  amount: number;
}

export interface SpendingEntry extends LedgerEntry {
  segment: SpendingSegment;
  isRefund: boolean;
}

export interface BillReference {
  origin: string;
  billMonth: number;
  billYear: number;
}

export type BillDetailStatus = "detailed" | "partial" | "missing";

export interface BillEvent extends BillReference {
  date: Date;
  status: BillDetailStatus;
  billTotal: number;
  itemizedTotal: number;
  /** Valor do lançamento que ficou fora do gasto, por já contar nas compras. */
  ignoredAmount: number;
  /** Valor mantido no gasto por não haver compra correspondente no banco. */
  undetailedAmount: number;
  interestAmount: number;
}

export interface BillEvidence {
  hasAdjustment: boolean;
  hasUndetailedBills: boolean;
  ignoredTotal: number;
  undetailedTotal: number;
  bills: Array<Omit<BillEvent, "date">>;
}

export interface SpendingLedger {
  expenses: SpendingEntry[];
  incomes: LedgerEntry[];
  billEvents: BillEvent[];
}

export const DEFAULT_CLOSING_DAY = 13;

// Receitas que podem trazer "devolução" ou "reembolso" no texto sem ser estorno de compra.
const COMMON_INCOME = /SAL[AÁ]RIO|IMPOSTO|\bIRPF\b|RESTITUI|EMPR[EÉ]STIMO/i;
const INCOME_CATEGORY = /sal[aá]rio|\brendas?\b|receita|rendimento/i;
const BILL_PAYMENT = /\b(?:PAG(?:AMENTO|TO?)?|PGTO)\.?\s*(?:DE\s*)?(?:FATURA|FAT\b)/i;
// IOF e multa só são custo de dívida quando a descrição cita atraso ou crédito rotativo.
const DEBT_COST = /\bJUROS\b|\bENCARGOS?\b|\b(?:IOF|MULTA)\b.*(?:ROTATIVO|ATRASO|FINANC|FATURA)/i;
const INTEREST_FREE = /\b(?:SEM|S\/)\s*JUROS/i;

const toCents = (value: number) => Math.round(value * 100);
const fromCents = (cents: number) => cents / 100 || 0;
const monthIndex = (year: number, month: number) => year * 12 + (month - 1);
const dateMonthIndex = (date: Date) => monthIndex(date.getFullYear(), date.getMonth() + 1);

function billFromIndex(origin: string, index: number): BillReference {
  return { origin, billMonth: (index % 12) + 1, billYear: Math.floor(index / 12) };
}

/**
 * Crédito que devolve uma compra. O tipo informado pela Pluggy decide quando existe;
 * sem ele vale a descrição, desde que nada indique receita comum (fixa, recorrente,
 * classificada pelo usuário em categoria de renda ou com termo típico de receita).
 */
export function isRefundTransaction(tx: SpendingTransaction): boolean {
  if (tx.type !== "INCOME" || tx.investmentTransaction) return false;
  const kinds = (tx.pluggyLinks ?? []).map((link) => link.creditKind).filter((kind) => kind !== null);
  if (kinds.length > 0) return kinds.includes("refund");
  if (tx.isFixed || tx.recurringExpenseId) return false;
  if (tx.category && INCOME_CATEGORY.test(tx.category.name)) return false;
  return isRefundDescription(tx.description) && !COMMON_INCOME.test(tx.description);
}

function isDebtCost(description: string): boolean {
  return DEBT_COST.test(description) && !INTEREST_FREE.test(description);
}

function isInheritedInstallment(tx: SpendingTransaction): boolean {
  if (!tx.isInstallment) return false;
  if (tx.currentInstallment) return tx.currentInstallment > 1;
  return !!tx.installment && dateMonthIndex(tx.installment.startDate) < dateMonthIndex(tx.date);
}

function segmentFor(tx: SpendingTransaction): SpendingSegment {
  if (isDebtCost(tx.description)) return "debtCost";
  if (isInheritedInstallment(tx)) return "inheritedInstallments";
  if (tx.isFixed || tx.recurringExpenseId) return "fixed";
  return "current";
}

interface BillLink extends BillReference {
  /** false quando não há BillPayment e a fatura foi deduzida da descrição. */
  registered: boolean;
  role: "payment" | "rolled";
  total: number;
  paid: number;
  carried: number;
  interest: number;
}

interface BillIndex {
  byTransaction: Map<string, { payment: BillPaymentRecord; role: BillLink["role"] }>;
  byInstallment: Map<string, BillPaymentRecord>;
  cards: CardOrigin[];
  defaultClosingDay: number;
}

function indexBillPayments(billPayments: BillPaymentRecord[], origins: CardOrigin[], defaultClosingDay: number): BillIndex {
  const cards = origins.filter(({ type }) => type === "CREDIT_CARD");
  const index: BillIndex = { byTransaction: new Map(), byInstallment: new Map(), cards, defaultClosingDay };
  for (const payment of billPayments) {
    if (payment.entryTransactionId) index.byTransaction.set(payment.entryTransactionId, { payment, role: "payment" });
    for (const id of [payment.carryoverTransactionId, payment.linkedTransactionId]) {
      if (id) index.byTransaction.set(id, { payment, role: "rolled" });
    }
    if (payment.installmentId) index.byInstallment.set(payment.installmentId, payment);
  }
  return index;
}

const isUnlinkedBillPayment = (tx: SpendingTransaction) => BILL_PAYMENT.test(tx.description);
const isUnlinkedRolledBalance = (tx: SpendingTransaction) =>
  isCarryoverTransaction(tx.description) && !isDebtCost(tx.description);

/** Última fatura fechada antes do dia do lançamento, do cartão que ele cita pelo nome. */
function namedBill(tx: SpendingTransaction, { cards, defaultClosingDay }: BillIndex): BillReference | null {
  if (tx.isInstallment || tx.installmentId) return null;
  const name = namedBillCard(tx.description, cards.map((card) => card.name));
  // Pagamento lançado no próprio cartão segue a regra da fatura do mês.
  if (!name || (isUnlinkedBillPayment(tx) && cards.some((card) => card.name === tx.origin))) return null;
  const card = cards.find((candidate) => candidate.name === name)!;
  const index = dateMonthIndex(tx.date);
  // Um vencimento no início do mês pode fechar no mês anterior.
  const effective = hasEffectiveChange(card, monthKey(tx.date.getFullYear(), tx.date.getMonth() + 1));
  for (const offset of effective ? [1, 0, -1] : [0, -1]) {
    const bill = billFromIndex(name, index + offset);
    const [, closing] = billCycle(bill, card, defaultClosingDay);
    if (tx.date > closing) return bill;
  }
  return null;
}

export function billCycle(bill: BillReference, card?: CardOrigin, fallback = DEFAULT_CLOSING_DAY) {
  return getBillCycle(bill.billYear, bill.billMonth, fallback, card && { ...card, dueDateDay: card.dueDateDay ?? null });
}

/** Fatura a que o lançamento se refere, ou null quando é uma despesa comum. */
function resolveBillLink(tx: SpendingTransaction, index: BillIndex): BillLink | null {
  if (tx.type !== "EXPENSE") return null;
  const linked =
    index.byTransaction.get(tx.id) ??
    (tx.installmentId && index.byInstallment.has(tx.installmentId)
      ? { payment: index.byInstallment.get(tx.installmentId)!, role: "rolled" as const }
      : undefined);
  if (linked) {
    const { payment, role } = linked;
    const interest = payment.interestAmount ?? 0;
    return {
      registered: true,
      role,
      origin: payment.origin,
      billMonth: payment.billMonth,
      billYear: payment.billYear,
      total: payment.totalBillAmount,
      paid: payment.amountPaid,
      carried: payment.amountCarried,
      // Saldo importado menor que o esperado gera "juros" negativos: não há juros.
      interest: interest > 0 ? interest : 0,
    };
  }

  // Sem registro de pagamento: o próprio lançamento diz quanto da fatura ele representa.
  const amount = Math.abs(tx.amount);
  if (isUnlinkedRolledBalance(tx)) {
    const parcels = tx.installment?.totalInstallments ?? tx.totalInstallments ?? 1;
    const monthsBack = tx.currentInstallment ?? 1;
    const total = amount * parcels;
    return {
      registered: false,
      role: "rolled",
      ...billFromIndex(tx.origin, dateMonthIndex(tx.date) - monthsBack),
      total, paid: 0, carried: total, interest: 0,
    };
  }
  const named = namedBill(tx, index);
  if (named || isUnlinkedBillPayment(tx)) {
    return {
      registered: false,
      role: "payment",
      ...(named ?? billFromIndex(tx.origin, dateMonthIndex(tx.date))),
      total: amount, paid: amount, carried: 0, interest: 0,
    };
  }
  return null;
}

/** Faturas cujas compras precisam ser buscadas para calcular o gasto destes lançamentos. */
export function findBillReferences(
  transactions: SpendingTransaction[],
  billPayments: BillPaymentRecord[],
  origins: CardOrigin[] = [],
  defaultClosingDay = DEFAULT_CLOSING_DAY
): BillReference[] {
  const index = indexBillPayments(billPayments, origins, defaultClosingDay);
  const references = new Map<string, BillReference>();
  for (const tx of transactions) {
    if (tx.investmentTransaction) continue;
    const link = resolveBillLink(tx, index);
    if (!link) continue;
    const { origin, billMonth, billYear } = link;
    references.set(`${origin}|${billYear}-${billMonth}`, { origin, billMonth, billYear });
  }
  return Array.from(references.values());
}

export interface SpendingInput {
  transactions: SpendingTransaction[];
  billPayments?: BillPaymentRecord[];
  /** Lançamentos dos cartões nos ciclos de findBillReferences. */
  cardActivity?: SpendingTransaction[];
  origins?: CardOrigin[];
  /** Fechamento usado quando o cartão não tem o próprio dia configurado. */
  defaultClosingDay?: number;
}

export function buildSpendingLedger({
  transactions,
  billPayments = [],
  cardActivity = [],
  origins = [],
  defaultClosingDay = DEFAULT_CLOSING_DAY,
}: SpendingInput): SpendingLedger {
  const index = indexBillPayments(billPayments, origins, defaultClosingDay);
  const originByName = new Map(origins.map((origin) => [origin.name, origin]));
  const ledger: SpendingLedger = { expenses: [], incomes: [], billEvents: [] };

  /** Compras menos estornos gravados no ciclo da fatura, sem os lançamentos de pagamento. */
  const itemizedCents = (bill: BillReference): number => {
    const [start, end] = billCycle(bill, originByName.get(bill.origin), defaultClosingDay);
    let cents = 0;
    for (const tx of cardActivity) {
      if (tx.origin !== bill.origin || tx.investmentTransaction || tx.date < start || tx.date > end) continue;
      if (isRefundTransaction(tx)) cents -= toCents(Math.abs(tx.amount));
      else if (tx.type === "EXPENSE" && !resolveBillLink(tx, index)) cents += toCents(Math.abs(tx.amount));
    }
    return cents;
  };

  /** Saldo de faturas anteriores cobrado dentro desta fatura. */
  const rolledInCents = (bill: BillReference): number => {
    const target = monthIndex(bill.billYear, bill.billMonth);
    let cents = 0;
    for (const payment of billPayments) {
      if (payment.origin !== bill.origin) continue;
      const distance = target - monthIndex(payment.billYear, payment.billMonth);
      const parcels = payment.paymentType === "FINANCED" ? payment.installment?.totalInstallments ?? 1 : 1;
      if (distance < 1 || distance > parcels) continue;
      cents += toCents((payment.amountCarried + (payment.interestAmount ?? 0)) / parcels);
    }
    return cents;
  };

  const addBillTransaction = (tx: SpendingTransaction, link: BillLink) => {
    // Pagamento sem vínculo que saiu de uma conta: não dá para saber de qual cartão é.
    const unknownCard =
      link.role === "payment" && !link.registered && originByName.get(link.origin)?.type !== "CREDIT_CARD";
    const itemized = unknownCard ? 0 : itemizedCents(link);
    const total = toCents(link.total);
    const rolledIn = link.registered ? rolledInCents(link) : 0;
    // Saldo anterior maior que a própria fatura não pode estar dentro dela.
    const newInBill = rolledIn > total ? total : total - rolledIn;
    const missing = newInBill - itemized;
    const undetailed = missing > 0 ? missing : 0;

    const paid = toCents(link.paid);
    const keptInPayment = undetailed < paid ? undetailed : paid;
    const carried = toCents(link.carried);
    const ratio =
      link.role === "payment"
        ? paid > 0 ? keptInPayment / paid : 0
        : carried > 0 ? Math.min(1, (undetailed - keptInPayment) / carried) : 0;

    const amount = toCents(Math.abs(tx.amount));
    const interest =
      link.role === "rolled" && link.interest > 0
        ? Math.round((amount * link.interest) / (link.carried + link.interest))
        : 0;
    const kept = Math.round((amount - interest) * ratio);

    if (kept > 0) {
      const segment =
        link.role === "rolled" ? "inheritedInstallments" : isUnlinkedBillPayment(tx) || link.registered ? "current" : segmentFor(tx);
      ledger.expenses.push({ transaction: tx, amount: fromCents(kept), segment, isRefund: false });
    }
    if (interest > 0) {
      ledger.expenses.push({ transaction: tx, amount: fromCents(interest), segment: "debtCost", isRefund: false });
    }
    ledger.billEvents.push({
      date: tx.date,
      origin: link.origin,
      billMonth: link.billMonth,
      billYear: link.billYear,
      status: undetailed === 0 ? "detailed" : itemized > 0 ? "partial" : "missing",
      billTotal: fromCents(total),
      itemizedTotal: fromCents(itemized),
      ignoredAmount: fromCents(amount - interest - kept),
      undetailedAmount: fromCents(kept),
      interestAmount: fromCents(interest),
    });
  };

  for (const tx of transactions) {
    if (tx.investmentTransaction) continue;
    const amount = fromCents(toCents(Math.abs(tx.amount)));
    if (tx.type === "INCOME") {
      if (isRefundTransaction(tx)) {
        ledger.expenses.push({ transaction: tx, amount: -amount, segment: segmentFor(tx), isRefund: true });
      } else {
        ledger.incomes.push({ transaction: tx, amount });
      }
    } else if (tx.type === "EXPENSE") {
      const link = resolveBillLink(tx, index);
      if (link) addBillTransaction(tx, link);
      else ledger.expenses.push({ transaction: tx, amount, segment: segmentFor(tx), isRefund: false });
    }
  }
  return ledger;
}

export function entriesBetween<T extends LedgerEntry>(entries: T[], start: Date, end: Date): T[] {
  return entries.filter(({ transaction }) => transaction.date >= start && transaction.date <= end);
}

export function totalOf(entries: LedgerEntry[]): number {
  return fromCents(entries.reduce((cents, entry) => cents + toCents(entry.amount), 0));
}

/** Quantidade de lançamentos de gasto, sem estornos (um lançamento pode gerar duas entradas). */
export function countPurchases(entries: SpendingEntry[]): number {
  return new Set(entries.filter((entry) => !entry.isRefund).map((entry) => entry.transaction)).size;
}

/** Uma linha por lançamento, para listas: junta principal e juros do mesmo saldo rolado. */
export function perTransaction(entries: SpendingEntry[]): Array<Omit<SpendingEntry, "segment">> {
  const rows = new Map<SpendingTransaction, SpendingEntry[]>();
  for (const entry of entries) {
    const row = rows.get(entry.transaction);
    if (row) row.push(entry);
    else rows.set(entry.transaction, [entry]);
  }
  return Array.from(rows.values()).map((row) => ({
    transaction: row[0].transaction,
    amount: totalOf(row),
    isRefund: row[0].isRefund,
  }));
}

export interface CategoryTotal {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  total: number;
}

export function categoryOf(tx: SpendingTransaction): Omit<CategoryTotal, "total"> {
  if (!tx.categoryId || !tx.category) {
    return { categoryId: UNCATEGORIZED_ID, categoryName: UNCATEGORIZED_NAME, categoryColor: UNCATEGORIZED_COLOR };
  }
  return { categoryId: tx.categoryId, categoryName: tx.category.name, categoryColor: tx.category.color };
}

/** Agrupa mantendo a ordem de aparição. */
export function groupEntries<T extends LedgerEntry>(entries: T[], keyOf: (entry: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return groups;
}

/** Total por categoria, do maior para o menor. A soma é igual a totalOf(entries). */
export function totalsByCategory(entries: SpendingEntry[]): CategoryTotal[] {
  return Array.from(groupEntries(entries, (entry) => categoryOf(entry.transaction).categoryId).values())
    .map((group) => ({ ...categoryOf(group[0].transaction), total: totalOf(group) }))
    .sort((a, b) => b.total - a.total);
}

export type ExpenseBreakdown = Record<SpendingSegment | "total", number>;

/** As quatro partes do gasto. Não se sobrepõem e somam totalOf(entries). */
export function segmentsOf(entries: SpendingEntry[]): ExpenseBreakdown {
  const part = (segment: SpendingSegment) => totalOf(entries.filter((entry) => entry.segment === segment));
  return {
    current: part("current"),
    fixed: part("fixed"),
    inheritedInstallments: part("inheritedInstallments"),
    debtCost: part("debtCost"),
    total: totalOf(entries),
  };
}

export function refundsOf(entries: SpendingEntry[]): { total: number; count: number } {
  const refunds = entries.filter((entry) => entry.isRefund);
  return { total: -totalOf(refunds) || 0, count: refunds.length };
}

export function billEvidenceOf(events: BillEvent[], start?: Date, end?: Date): BillEvidence {
  const selected = events.filter((event) => (!start || event.date >= start) && (!end || event.date <= end));
  const sum = (key: "ignoredAmount" | "undetailedAmount") =>
    fromCents(selected.reduce((cents, event) => cents + toCents(event[key]), 0));
  const ignoredTotal = sum("ignoredAmount");
  const undetailedTotal = sum("undetailedAmount");
  return {
    hasAdjustment: ignoredTotal > 0,
    hasUndetailedBills: undetailedTotal > 0,
    ignoredTotal,
    undetailedTotal,
    bills: selected.map(({ date: _date, ...bill }) => bill),
  };
}
