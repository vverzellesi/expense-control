/**
 * Compromissos dos próximos meses: contas fixas, assinaturas e parcelas. Módulo sem acesso
 * a banco. Os dados vêm de commitments/data.ts.
 *
 * O QUE JÁ ESTÁ GRAVADO vale pelo valor do livro de gastos (src/lib/spending.ts), para o
 * mês fechar com as outras telas. Estornos não reduzem compromisso.
 *
 * O QUE FALTA é projetado: parcelas não gravadas e recorrentes ativas sem lançamento no
 * mês.
 *
 * FATURA DE CARTÃO fica de fora quando as compras do cartão estão gravadas, porque cada uma
 * já conta na própria data.
 *
 * CADA LANÇAMENTO cai em uma só parte, nesta precedência: parcela > assinatura ou fixa.
 */
import { addMonthsClamped } from "@/lib/date-utils";
import { summarizePurchase, type InstallmentPurchase, type Parcel } from "@/lib/installment-schedule";
import { matchRecurring } from "@/lib/recurring-matcher";
import { findBillReferences, type SpendingLedger, type SpendingTransaction } from "@/lib/spending";
import { toLocalDateString } from "@/lib/utils";
import { billedCards } from "./card-bill";
import { classifyRecurring, isConsumptionBill } from "./classification";
import { dayInMonth, fromCents, monthIndexOf, monthKey, monthLabel, sumAmounts, toCents } from "./months";
import { findDuplicateSubscriptions, findPriceIncrease, type Charge } from "./price-history";
import type {
  ChargeStatus,
  CommitmentIncome,
  CommitmentsResponse,
  CommitmentTotal,
  ExcludedCommitment,
  InstallmentCommitment,
  PriceIncrease,
  RecurringCommitment,
  UnlinkedCharge,
} from "./types";

/** Meses de histórico usados no valor atual e no aumento de preço. */
export const HISTORY_MONTHS = 12;
const INCOME_MONTHS = 3;

interface CategoryInfo {
  name: string;
  color: string;
}

export interface CommitmentParcel extends Parcel {
  id: string;
  origin: string;
  category: CategoryInfo | null;
}

export interface CommitmentPurchase extends InstallmentPurchase {
  source: "group" | "standalone";
  parcels: CommitmentParcel[];
}

export interface CommitmentRecurring {
  id: string;
  description: string;
  defaultAmount: number;
  dayOfMonth: number;
  origin: string;
  categoryId: string | null;
  category: CategoryInfo | null;
}

export interface CommitmentsInput {
  endOfToday: Date;
  purchases: CommitmentPurchase[];
  /** Recorrentes ativas de despesa. */
  recurrings: CommitmentRecurring[];
  /** Nomes das origens que são cartão de crédito. */
  cards: string[];
  /** De historyStart(endOfToday) até ledgerEnd, no mínimo o fim do mês seguinte. */
  ledger: SpendingLedger;
  ledgerEnd: Date;
  canViewIncome: boolean;
}

export const historyStart = (endOfToday: Date) => new Date(endOfToday.getFullYear(), endOfToday.getMonth() - HISTORY_MONTHS, 1);

const BILL_MESSAGE = "Fatura cujas compras já contam na data de cada uma. Somar de novo duplicaria o gasto.";

/** Pagamento de fatura ou saldo rolado, pelas mesmas regras do cálculo de gasto. */
function isBillPayment(transaction: SpendingTransaction): boolean {
  return findBillReferences([transaction], []).length > 0;
}

interface MonthParts {
  fixed: number;
  subscription: number;
  installment: number;
  charged: number;
}

export function buildCommitments(input: CommitmentsInput): CommitmentsResponse {
  const { endOfToday, ledger, ledgerEnd } = input;
  const currentMonth = monthIndexOf(endOfToday);
  const ledgerStart = historyStart(endOfToday);
  const excluded: ExcludedCommitment[] = [];

  const recorded = new Map<string, { transaction: SpendingTransaction; cents: number }>();
  for (const { transaction, amount, isRefund } of ledger.expenses) {
    if (isRefund) continue;
    const cents = (recorded.get(transaction.id)?.cents ?? 0) + toCents(amount);
    recorded.set(transaction.id, { transaction, cents });
  }

  const parts = new Map<number, MonthParts>();
  const addToMonth = (part: "fixed" | "subscription" | "installment", date: Date, amount: number, isCharged: boolean) => {
    const month = monthIndexOf(date);
    if (month < currentMonth) return;
    const entry = parts.get(month) ?? { fixed: 0, subscription: 0, installment: 0, charged: 0 };
    entry[part] += toCents(amount);
    if (isCharged) entry.charged += toCents(amount);
    parts.set(month, entry);
  };

  // Parcelas
  const installments: InstallmentCommitment[] = [];
  const parcelIds = new Set<string>();
  for (const purchase of input.purchases) {
    const original = summarizePurchase(purchase, endOfToday);
    if (!original || monthIndexOf(original.endDate) < currentMonth) continue;
    const counted = summarizePurchase(applyCountedAmounts(purchase, recorded, ledgerStart, ledgerEnd), endOfToday)!;
    const openFrom = (schedule: typeof counted.schedule) =>
      sumAmounts(schedule.filter(({ date }) => monthIndexOf(date) >= currentMonth).map(({ amount }) => amount));
    if (openFrom(counted.schedule) === 0) {
      if (openFrom(original.schedule) > 0) {
        excluded.push({
          type: "installment", id: purchase.id, description: purchase.description, monthlyAmount: fromCents(toCents(purchase.installmentAmount)),
          reason: "BILL_ALREADY_COUNTED", message: BILL_MESSAGE,
        });
      }
      continue;
    }

    const { schedule } = counted;
    const parcels = schedule.map(({ number, date, amount }) => {
      const transaction = purchase.parcels.find((parcel) => parcel.date === date);
      if (transaction) parcelIds.add(transaction.id);
      const isCharged = date <= endOfToday;
      addToMonth("installment", date, amount, isCharged);
      const status: ChargeStatus = isCharged ? "charged" : transaction ? "recorded" : "projected";
      return { number, date: toLocalDateString(date), amount: fromCents(toCents(amount)), status, transactionId: transaction?.id ?? null };
    });
    const next = parcels.find(({ status }) => status !== "charged") ?? parcels[parcels.length - 1];
    const [sample] = purchase.parcels;
    installments.push({
      id: purchase.id,
      source: purchase.source,
      description: purchase.description,
      origin: sample.origin,
      categoryName: sample.category?.name ?? null,
      categoryColor: sample.category?.color ?? null,
      monthlyAmount: next.amount,
      currentInstallment: counted.paidInstallments,
      totalInstallments: counted.totalInstallments,
      remainingInstallments: counted.remainingInstallments,
      remainingAmount: counted.remainingAmount,
      startDate: toLocalDateString(addMonthsClamped(schedule[0].date, 1 - schedule[0].number)),
      endDate: toLocalDateString(counted.endDate),
      endMonth: monthKey(monthIndexOf(counted.endDate)),
      isActive: counted.isActive,
      parcels,
    });
  }
  installments.sort((a, b) => a.endDate.localeCompare(b.endDate) || b.monthlyAmount - a.monthlyAmount);

  // Recorrentes e lançamentos avulsos
  const cardsInUse = cardsWithPurchases(input, currentMonth);
  const isCardBill = (description: string) => {
    const cards = billedCards(description, input.cards);
    return cards.length > 0 && cards.every((card) => cardsInUse.has(card));
  };
  const billIds = new Set<string>();
  const recurrings = input.recurrings.filter((recurring) => {
    if (!isBillPayment(asTransaction(recurring)) && !isCardBill(recurring.description)) return true;
    billIds.add(recurring.id);
    excluded.push({
      type: "recurring", id: recurring.id, description: recurring.description, monthlyAmount: Math.abs(recurring.defaultAmount),
      reason: "BILL_ALREADY_COUNTED", message: BILL_MESSAGE,
    });
    return false;
  });
  const kinds = new Map(recurrings.map((recurring) => [recurring.id, classifyRecurring(recurring.description)]));
  const chargesOf = new Map<string, Charge[]>(recurrings.map(({ id }) => [id, []]));
  const linkTo = (id: string, date: Date, cents: number) => chargesOf.get(id)!.push({ date, amount: fromCents(cents) });
  const hasChargeIn = (id: string, month: number) => chargesOf.get(id)!.some(({ date }) => monthIndexOf(date) === month);

  const rows = Array.from(recorded.values());
  for (const { transaction, cents } of rows) {
    if (transaction.recurringExpenseId && chargesOf.has(transaction.recurringExpenseId)) {
      linkTo(transaction.recurringExpenseId, transaction.date, cents);
    }
  }
  const unlinkedCharges: UnlinkedCharge[] = [];
  for (const { transaction, cents } of rows) {
    const { id, date, description } = transaction;
    const month = monthIndexOf(date);
    if (month < currentMonth || parcelIds.has(id)) continue;
    const amount = fromCents(cents);
    const isCharged = date <= endOfToday;
    const isParcel = !!transaction.isInstallment || !!transaction.installmentId;
    const linkedKind = !isParcel && transaction.recurringExpenseId ? kinds.get(transaction.recurringExpenseId)?.kind : undefined;
    if (linkedKind) {
      addToMonth(linkedKind, date, amount, isCharged);
      continue;
    }
    if (!isParcel && !transaction.isFixed && !transaction.recurringExpenseId) continue;
    const paysBill = billIds.has(transaction.recurringExpenseId ?? "") || isBillPayment(transaction) || isCardBill(description);
    if (!isParcel && paysBill) continue;

    if (!isParcel && !transaction.recurringExpenseId) {
      const match = matchRecurring(transaction, recurrings, (recurring) => hasChargeIn(recurring.id, month));
      if (match.recurring) {
        linkTo(match.recurring.id, date, cents);
        addToMonth(kinds.get(match.recurring.id)!.kind, date, amount, isCharged);
        continue;
      }
    }
    const kind = isParcel ? "installment" : classifyRecurring(description).kind;
    addToMonth(kind, date, amount, isCharged);
    unlinkedCharges.push({ transactionId: id, description, kind, month: monthKey(month), date: toLocalDateString(date), amount });
  }
  const lastMonth = Math.max(
    currentMonth,
    ...Array.from(parts.entries()).filter(([, part]) => part.installment > 0).map(([month]) => month)
  );
  const priceIncreases: PriceIncrease[] = [];
  const pastChargesOf = new Map<string, Charge[]>();
  const items = recurrings.map((recurring): RecurringCommitment => {
    const classification = kinds.get(recurring.id)!;
    const charges = chargesOf.get(recurring.id)!.sort((a, b) => a.date.getTime() - b.date.getTime());
    const past = charges.filter(({ date }) => date <= endOfToday);
    pastChargesOf.set(recurring.id, past);
    const last = past[past.length - 1];
    const monthlyAmount = last?.amount ?? fromCents(toCents(Math.abs(recurring.defaultAmount)));

    for (let month = currentMonth; month <= lastMonth; month++) {
      if (!hasChargeIn(recurring.id, month)) {
        addToMonth(classification.kind, dayInMonth(month, recurring.dayOfMonth), monthlyAmount, false);
      }
    }

    const increase = isConsumptionBill(recurring.description, recurring.category?.name) ? null : findPriceIncrease(past);
    if (increase) {
      priceIncreases.push({
        recurringId: recurring.id, description: recurring.description, kind: classification.kind,
        ...increase, changedAt: toLocalDateString(increase.changedAt),
      });
    }

    const projectedMonth = hasChargeIn(recurring.id, currentMonth) ? currentMonth + 1 : currentMonth;
    const nextCharge = charges.find(({ date }) => date > endOfToday && monthIndexOf(date) <= projectedMonth);
    return {
      id: recurring.id,
      description: recurring.description,
      origin: recurring.origin,
      categoryName: recurring.category?.name ?? null,
      categoryColor: recurring.category?.color ?? null,
      dayOfMonth: recurring.dayOfMonth,
      monthlyAmount,
      annualAmount: fromCents(toCents(monthlyAmount) * 12),
      lastChargeDate: last ? toLocalDateString(last.date) : null,
      nextChargeDate: toLocalDateString(nextCharge?.date ?? dayInMonth(projectedMonth, recurring.dayOfMonth)),
      classification,
    };
  });
  items.sort((a, b) => b.monthlyAmount - a.monthlyAmount);
  priceIncreases.sort((a, b) => b.annualDifference - a.annualDifference);
  const subscriptions = items.filter(({ classification }) => classification.kind === "subscription");
  const fixed = items.filter(({ classification }) => classification.kind === "fixed");

  const months = Array.from({ length: lastMonth - currentMonth + 1 }, (_, i) => {
    const month = currentMonth + i;
    const part = parts.get(month) ?? { fixed: 0, subscription: 0, installment: 0, charged: 0 };
    return {
      month: monthKey(month),
      label: monthLabel(month),
      total: fromCents(part.fixed + part.subscription + part.installment),
      fixed: fromCents(part.fixed),
      subscriptions: fromCents(part.subscription),
      installments: fromCents(part.installment),
      charged: fromCents(part.charged),
    };
  });

  const income = averageIncome(ledger, currentMonth, input.canViewIncome);
  const totalOf = (monthly: number, annual: number): CommitmentTotal => ({
    monthly,
    annual,
    incomePercentage: income.monthlyAverage ? Math.round((monthly / income.monthlyAverage) * 10000) / 100 : null,
  });
  const recurringTotal = (list: RecurringCommitment[]) =>
    totalOf(sumAmounts(list.map((item) => item.monthlyAmount)), sumAmounts(list.map((item) => item.annualAmount)));
  const totals = {
    subscriptions: recurringTotal(subscriptions),
    fixed: recurringTotal(fixed),
    installments: totalOf(months[1]?.installments ?? 0, sumAmounts(months.slice(1, 13).map((month) => month.installments))),
  };
  const partials = Object.values(totals);

  return {
    currentMonth: monthKey(currentMonth),
    months,
    installments,
    releaseCurve: buildReleaseCurve(installments, currentMonth),
    subscriptions,
    fixed,
    unlinkedCharges: unlinkedCharges
      .filter(({ month }) => month <= monthKey(lastMonth))
      .sort((a, b) => a.date.localeCompare(b.date)),
    priceIncreases,
    possibleDuplicates: findDuplicateSubscriptions(
      subscriptions.map(({ id, description, monthlyAmount, classification }) => ({
        id, description, monthlyAmount, service: classification.service, charges: pastChargesOf.get(id)!,
      })),
      endOfToday
    ),
    totals: {
      ...totals,
      committed: totalOf(sumAmounts(partials.map((total) => total.monthly)), sumAmounts(partials.map((total) => total.annual))),
    },
    income,
    excluded,
  };
}

/**
 * Cartões com compra gravada do mês passado até hoje. Sem compras gravadas, a fatura é o
 * único registro do gasto e continua contando.
 */
function cardsWithPurchases({ ledger, cards, endOfToday }: CommitmentsInput, currentMonth: number): Set<string> {
  return new Set(
    ledger.expenses
      .filter(({ transaction, isRefund }) => {
        const { date, description } = transaction;
        if (isRefund || date > endOfToday || monthIndexOf(date) < currentMonth - 1) return false;
        return !isBillPayment(transaction) && billedCards(description, cards).length === 0;
      })
      .map(({ transaction }) => transaction.origin)
  );
}

/** Recorrente no formato que as regras de gasto avaliam. */
function asTransaction(recurring: CommitmentRecurring): SpendingTransaction {
  const { id, description, defaultAmount, origin, categoryId } = recurring;
  return { id, description, amount: defaultAmount, date: new Date(), type: "EXPENSE", origin, categoryId };
}

/**
 * Troca o valor das parcelas gravadas pelo que conta como gasto. Só muda em financiamento
 * de fatura, em que as compras já contam nas suas datas. Parcelas ainda não gravadas
 * seguem a proporção da última gravada.
 */
function applyCountedAmounts(
  purchase: CommitmentPurchase,
  recorded: Map<string, { cents: number }>,
  start: Date,
  end: Date
): InstallmentPurchase {
  let ratio = 1;
  let latest = 0;
  const parcels = purchase.parcels.map((parcel) => {
    if (parcel.date < start || parcel.date > end) return parcel;
    const full = toCents(Math.abs(parcel.amount));
    const cents = recorded.get(parcel.id)?.cents ?? 0;
    if (full > 0 && parcel.date.getTime() > latest) {
      latest = parcel.date.getTime();
      ratio = cents / full;
    }
    return { ...parcel, amount: fromCents(cents) };
  });
  return { ...purchase, parcels, installmentAmount: purchase.installmentAmount * ratio };
}

/** Cada compra libera sua parcela no mês seguinte ao término. */
function buildReleaseCurve(installments: InstallmentCommitment[], currentMonth: number) {
  if (installments.length === 0) return [];
  const lastEnd = installments.map(({ endMonth }) => endMonth).sort()[installments.length - 1];
  const curve: CommitmentsResponse["releaseCurve"] = [];
  let cumulative = 0;
  for (let ended = currentMonth; monthKey(ended) <= lastEnd; ended++) {
    const finished = installments.filter(({ endMonth }) => endMonth === monthKey(ended));
    const released = sumAmounts(finished.map(({ monthlyAmount }) => monthlyAmount));
    cumulative = sumAmounts([cumulative, released]);
    curve.push({ month: monthKey(ended + 1), label: monthLabel(ended + 1), released, cumulative, purchaseIds: finished.map(({ id }) => id) });
  }
  return curve;
}

function averageIncome(ledger: SpendingLedger, currentMonth: number, canView: boolean): CommitmentIncome {
  const unavailable = (unavailableReason: "NO_INCOME" | "NOT_ALLOWED"): CommitmentIncome => ({
    monthlyAverage: null, periodStart: null, periodEnd: null, monthsConsidered: 0, unavailableReason,
  });
  if (!canView) return unavailable("NOT_ALLOWED");
  const firstActivity = [...ledger.expenses, ...ledger.incomes].reduce(
    (first, { transaction }) => Math.min(first, monthIndexOf(transaction.date)),
    currentMonth
  );
  const start = Math.max(currentMonth - INCOME_MONTHS, firstActivity);
  const total = sumAmounts(
    ledger.incomes
      .filter(({ transaction }) => monthIndexOf(transaction.date) >= start && monthIndexOf(transaction.date) < currentMonth)
      .map(({ amount }) => amount)
  );
  if (total <= 0) return unavailable("NO_INCOME");
  const monthsConsidered = currentMonth - start;
  return {
    monthlyAverage: fromCents(toCents(total / monthsConsidered)),
    periodStart: monthKey(start),
    periodEnd: monthKey(currentMonth - 1),
    monthsConsidered,
    unavailableReason: null,
  };
}
