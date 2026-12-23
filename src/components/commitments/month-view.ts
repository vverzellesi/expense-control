import { compareMonths, monthName, shiftMonth, type MonthValue } from "@/components/common/month";
import type { RecurringKind } from "@/lib/commitments/classification";
import type {
  CommitmentMonth,
  CommitmentsResponse,
  InstallmentCommitment,
  PriceIncrease,
  RecurringCommitment,
  UnlinkedCharge,
} from "@/lib/commitments/types";

/** Este mês e os sete seguintes. */
export const CHART_MONTHS = 8;
/** Conta fixa que oscila pouco não pede atenção. Assinatura que sobe, sim. */
const FIXED_INCREASE_THRESHOLD = 10;

export type CommitmentKind = RecurringKind | "installment";

export type CommitmentSource =
  | { type: "recurring"; item: RecurringCommitment }
  | { type: "installment"; item: InstallmentCommitment }
  | { type: "unlinked"; item: UnlinkedCharge };

export interface MonthItem {
  key: string;
  kind: CommitmentKind;
  description: string;
  date: string;
  amount: number;
  isPaid: boolean;
  confirmed?: boolean;
  /** Só em parcelas. */
  parcelNumber?: number;
  source: CommitmentSource;
}

const toCents = (value: number) => Math.round(value * 100);
export const sumAmounts = (values: number[]) =>
  values.reduce((sum, value) => sum + toCents(value), 0) / 100;

export const toMonthKey = ({ month, year }: MonthValue) => `${year}-${String(month).padStart(2, "0")}`;

export function parseMonth(key: string): MonthValue {
  const [year, month] = key.split("-").map(Number);
  return { month, year };
}

export function lastDayOf({ month, year }: MonthValue): number {
  return new Date(year, month, 0).getDate();
}

export function daysBetween(from: string, to: string): number {
  const utc = (date: string) => {
    const [year, month, day] = date.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** "26 dez" */
export function shortDate(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day} ${monthName({ month }).slice(0, 3)}`;
}

/** "junho", ou "junho de 2028" quando só o nome deixaria dúvida sobre o ano. */
export function monthInText(key: string, currentMonth: string): string {
  const month = parseMonth(key);
  const isFar = Math.abs(compareMonths(month, parseMonth(currentMonth))) > 11;
  return isFar ? `${monthName(month)} de ${month.year}` : monthName(month);
}

export const formatAmount = (value: number) =>
  value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A API para no mês da última parcela. Dali em diante só restam as recorrentes. */
export function monthTotals(data: CommitmentsResponse, key: string): CommitmentMonth {
  const known = data.months.find(({ month }) => month === key);
  if (known) return known;
  const fixed = data.totals.fixed.monthly;
  const subscriptions = data.totals.subscriptions.monthly;
  return {
    month: key,
    label: key,
    total: sumAmounts([fixed, subscriptions]),
    fixed,
    subscriptions,
    installments: 0,
    charged: 0,
  };
}

export function chartMonths(data: CommitmentsResponse): (MonthValue & { value: number })[] {
  return Array.from({ length: CHART_MONTHS }, (_, index) => {
    const month = shiftMonth(parseMonth(data.currentMonth), index);
    return { ...month, value: monthTotals(data, toMonthKey(month)).total };
  });
}

/** Tudo o que cai no mês, por data. */
export function monthItems(data: CommitmentsResponse, key: string, today: string): MonthItem[] {
  const items: MonthItem[] = [];

  for (const [kind, list] of [
    ["fixed", data.fixed],
    ["subscription", data.subscriptions],
  ] as const) {
    for (const item of list) {
      if (key === data.currentMonth && data.forecast?.reviews.some(({ recurringId }) => recurringId === item.id)) continue;
      const records = item.charges?.filter(({ date }) => date.startsWith(key));
      if (records?.length) {
        records.filter(({ isInstallment }) => !isInstallment).forEach(({ date, amount }, index) => items.push({
          key: `${item.id}-${date}-${index}`, kind, description: item.description,
          date, amount, isPaid: date <= today, confirmed: date > today, source: { type: "recurring", item },
        }));
        continue;
      }
      const add = (date: string, isPaid: boolean) =>
        items.push({
          key: `${item.id}-${date}`,
          kind,
          description: item.description,
          date,
          amount: item.monthlyAmount,
          isPaid,
          source: { type: "recurring", item },
        });
      if (key === data.currentMonth) {
        if (item.lastChargeDate?.startsWith(key)) add(item.lastChargeDate, true);
        if (item.nextChargeDate.startsWith(key)) add(item.nextChargeDate, false);
      } else {
        const day = Math.min(item.dayOfMonth, lastDayOf(parseMonth(key)));
        add(
          item.nextChargeDate.startsWith(key) ? item.nextChargeDate : `${key}-${String(day).padStart(2, "0")}`,
          false
        );
      }
    }
  }

  for (const item of data.installments) {
    for (const parcel of item.parcels) {
      if (!parcel.date.startsWith(key) || parcel.amount <= 0) continue;
      items.push({
        key: `${item.id}-${parcel.number}`,
        kind: "installment",
        description: item.description,
        date: parcel.date,
        amount: parcel.amount,
        isPaid: parcel.status === "charged",
        confirmed: parcel.status === "recorded",
        parcelNumber: parcel.number,
        source: { type: "installment", item },
      });
    }
  }

  for (const item of data.unlinkedCharges) {
    if (item.month !== key) continue;
    items.push({
      key: item.transactionId,
      kind: item.kind,
      description: item.description,
      date: item.date,
      amount: item.amount,
      isPaid: item.date <= today,
      confirmed: item.date > today,
      source: { type: "unlinked", item },
    });
  }

  return items.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
}

/**
 * Diferença entre o total da API e as linhas. A resposta traz só a última cobrança de cada
 * recorrente, então uma segunda cobrança no mês, ou uma já gravada com outro valor, aparece aqui.
 */
export function monthAdjustment(items: MonthItem[], totals: CommitmentMonth): { paid: number; due: number } {
  const listed = (isPaid: boolean) =>
    sumAmounts(items.filter((item) => item.isPaid === isPaid).map(({ amount }) => amount));
  return {
    paid: sumAmounts([totals.charged, -listed(true)]),
    due: sumAmounts([totals.total, -totals.charged, -listed(false)]),
  };
}

export interface DueGroups {
  overdue: MonthItem[];
  nextDays: MonthItem[];
  later: MonthItem[];
  paid: MonthItem[];
}

export function groupByDue(items: MonthItem[], today: string): DueGroups {
  const groups: DueGroups = { overdue: [], nextDays: [], later: [], paid: [] };
  for (const item of items) {
    const days = daysBetween(today, item.date);
    if (item.isPaid) groups.paid.unshift(item);
    else if (days < 0) groups.overdue.push(item);
    else if (days <= 7) groups.nextDays.push(item);
    else groups.later.push(item);
  }
  return groups;
}

export interface CommitmentDrop {
  month: string;
  amount: number;
  /** Compras que terminam no mês anterior. */
  purchases: InstallmentCommitment[];
}

/** Primeiro mês, depois do escolhido, em que o fim de parcelas deixa o total menor que o do mês anterior. */
export function findDrop(data: CommitmentsResponse, after = data.currentMonth): CommitmentDrop | null {
  for (const { month, released, purchaseIds } of data.releaseCurve) {
    if (released <= 0 || month <= after) continue;
    const previous = toMonthKey(shiftMonth(parseMonth(month), -1));
    if (monthTotals(data, month).total >= monthTotals(data, previous).total) continue;
    return {
      month,
      amount: released,
      purchases: data.installments.filter(({ id }) => purchaseIds.includes(id)),
    };
  }
  return null;
}

/** Parte da renda média comprometida no mês. Null sem renda ou sem permissão para vê-la. */
export function incomeShare(data: CommitmentsResponse, total: number): number | null {
  const average = data.income.monthlyAverage;
  return average ? Math.round((total / average) * 100) : null;
}

export const increaseFor = (data: CommitmentsResponse, id: string): PriceIncrease | undefined =>
  data.priceIncreases.find(({ recurringId }) => recurringId === id);

export const isRelevantIncrease = ({ kind, percentage }: PriceIncrease) =>
  kind === "subscription" || percentage > FIXED_INCREASE_THRESHOLD;

export const duplicateFor = (data: CommitmentsResponse, id: string) =>
  data.possibleDuplicates.find(({ recurringIds }) => recurringIds.includes(id));

export interface Note {
  text: string;
  tone: "muted" | "warning" | "destructive";
}

/** O que a pessoa precisa ver primeiro na linha. */
export function alertFor(item: MonthItem, data: CommitmentsResponse, today: string): Note | null {
  const days = daysBetween(today, item.date);
  if (!item.isPaid && days < 0) return { text: "Sem lançamento", tone: "warning" };
  if (item.source.type === "recurring") {
    const increase = increaseFor(data, item.source.item.id);
    if (increase && isRelevantIncrease(increase)) {
      return { text: `Subiu ${formatAmount(increase.monthlyDifference)}`, tone: "warning" };
    }
    if (duplicateFor(data, item.source.item.id)) return { text: "Possível duplicada", tone: "warning" };
  }
  if (!item.isPaid && days <= 2) {
    return { text: days === 0 ? "Vence hoje" : days === 1 ? "Vence amanhã" : "Vence em 2 dias", tone: "warning" };
  }
  return null;
}

/** Quanto falta pagar da compra. Em mês futuro, conta a partir dele. */
export const remainingFrom = (item: InstallmentCommitment, key: string) =>
  sumAmounts(
    item.parcels.filter(({ date, status }) => status !== "charged" && date >= key).map(({ amount }) => amount)
  );
