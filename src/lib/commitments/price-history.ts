import { hasMultipleProducts, normalizeDescription } from "./classification";
import { fromCents, monthIndexOf, monthKey, monthLabel, sumAmounts, toCents } from "./months";

export interface Charge {
  date: Date;
  amount: number;
}

export interface PriceChange {
  previousAmount: number;
  currentAmount: number;
  /** Primeira cobrança com o valor atual. */
  changedAt: Date;
  monthlyDifference: number;
  annualDifference: number;
  percentage: number;
}

/** Compara o valor atual com o anterior diferente dele. Null quando não subiu. */
export function findPriceIncrease(charges: Charge[]): PriceChange | null {
  const history = [...charges].sort((a, b) => a.date.getTime() - b.date.getTime());
  if (history.length < 2) return null;
  const current = toCents(history[history.length - 1].amount);
  let first = history.length - 1;
  while (first > 0 && toCents(history[first - 1].amount) === current) first--;
  if (first === 0) return null;
  const previous = toCents(history[first - 1].amount);
  if (previous <= 0 || current <= previous) return null;
  return {
    previousAmount: fromCents(previous),
    currentAmount: fromCents(current),
    changedAt: history[first].date,
    monthlyDifference: fromCents(current - previous),
    annualDifference: fromCents((current - previous) * 12),
    percentage: Math.round(((current - previous) / previous) * 10000) / 100,
  };
}

export interface SubscriptionCharges {
  id: string;
  description: string;
  service: string | null;
  monthlyAmount: number;
  /** Cobranças já feitas. */
  charges: Charge[];
}

export interface DuplicateSubscription {
  service: string;
  recurringIds: string[];
  /** Mês mais recente em que foram cobradas juntas (AAAA-MM). */
  month: string;
  /** Economia se ficar só a mais cara. */
  possibleMonthlySaving: number;
  message: string;
}

const RECENT_MONTHS = 3;

/**
 * Exige o mesmo serviço (ou a mesma descrição) e cobrança das duas em um mesmo mês, entre
 * os três mais recentes. Marcas com vários produtos precisam também de descrição e valor
 * iguais. Serviços parecidos, como dois de música, não são duplicidade.
 */
export function findDuplicateSubscriptions(subscriptions: SubscriptionCharges[], today: Date): DuplicateSubscription[] {
  const groups = new Map<string, SubscriptionCharges[]>();
  for (const subscription of subscriptions) {
    const { service } = subscription;
    const description = normalizeDescription(subscription.description);
    const key =
      service && hasMultipleProducts(service)
        ? [service, description, toCents(subscription.monthlyAmount)].join("|")
        : service ?? description;
    groups.set(key, [...(groups.get(key) ?? []), subscription]);
  }

  const current = monthIndexOf(today);
  const duplicates: DuplicateSubscription[] = [];
  for (const group of Array.from(groups.values())) {
    for (let month = current; month > current - RECENT_MONTHS; month--) {
      const charged = group.filter(({ charges }) => charges.some(({ date }) => monthIndexOf(date) === month));
      if (charged.length < 2) continue;
      const service = charged[0].service ?? charged[0].description;
      const amounts = charged.map(({ monthlyAmount }) => monthlyAmount);
      duplicates.push({
        service,
        recurringIds: charged.map(({ id }) => id),
        month: monthKey(month),
        possibleMonthlySaving: sumAmounts([...amounts, -Math.max(...amounts)]),
        message: charged.length + " cobranças de " + service + " em " + monthLabel(month) + ".",
      });
      break;
    }
  }
  return duplicates;
}
