/**
 * Alertas do mês em uma lista única, do maior para o menor impacto em reais. Sem banco.
 *
 * REGRAS (as mesmas das telas atuais)
 * - overBudget: gasto líquido da categoria acima do orçamento, como em /api/summary.
 * - unusual: compra acima de 2x a média mensal da categoria nos 6 meses anteriores, com
 *   histórico em pelo menos 2 meses, como em /api/transactions/unusual.
 * - duplicate: mesmo estabelecimento e valor no mês, sem parcelas, como em
 *   /api/insights/duplicates.
 * - uncategorized: gasto líquido sem categoria.
 *
 * SEM REPETIÇÃO. Compra que está em um grupo de possível duplicada não vira também gasto
 * incomum. Gasto incomum de categoria com orçamento estourado aparece dentro do alerta do
 * orçamento, em unusualTransactions.
 */
import { UNCATEGORIZED_ID } from "@/lib/constants";
import { normalizeMerchant } from "@/lib/merchant-normalizer";
import {
  categoryOf,
  countPurchases,
  groupEntries,
  perTransaction,
  totalOf,
  totalsByCategory,
  type SpendingEntry,
} from "@/lib/spending";
import { toLocalDateString } from "@/lib/utils";
import { merchantName } from "./merchant-name";

type Names = Map<string, string> | undefined;
/** O nome das listas, quando quem chama já calculou, para o alerta e a linha dizerem o mesmo. */
const nameOf = (names: Names, description: string) =>
  names?.get(normalizeMerchant(description)) ?? merchantName(description);

const UNUSUAL_THRESHOLD = 2;
const MIN_MONTHS_FOR_HISTORY = 2;

export interface AlertTransaction {
  id: string;
  description: string;
  amount: number;
  /** AAAA-MM-DD */
  date: string;
  origin: string;
}

interface AlertBase {
  /** Estável para o mesmo mês: serve de chave na lista. */
  id: string;
  /** Reais em jogo; ordena a lista. */
  impact: number;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
}

export interface OverBudgetAlert extends AlertBase {
  type: "overBudget";
  /** impact = spent − budgetAmount */
  budgetAmount: number;
  spent: number;
  unusualTransactions: AlertTransaction[];
}

export interface UnusualAlert extends AlertBase {
  type: "unusual";
  /** impact = valor da compra − categoryAverage */
  categoryAverage: number;
  /** Chave de agrupamento e de filtro. */
  merchant: string;
  /** Nome de exibição, da descrição original da compra. */
  label: string;
  transaction: AlertTransaction;
}

export interface DuplicateAlert extends AlertBase {
  type: "duplicate";
  /** impact = amount × (count − 1) */
  amount: number;
  count: number;
  /** Chave de agrupamento e de filtro. */
  merchant: string;
  /** Nome de exibição, da descrição original da primeira compra. */
  label: string;
  transactions: AlertTransaction[];
}

export interface UncategorizedAlert extends AlertBase {
  type: "uncategorized";
  /** impact = gasto líquido sem categoria */
  count: number;
}

export type SpendingAlert = OverBudgetAlert | UnusualAlert | DuplicateAlert | UncategorizedAlert;

type Purchase = ReturnType<typeof perTransaction>[number];

const round2 = (value: number) => Math.round(value * 100) / 100;

function toAlertTransaction({ transaction, amount }: Purchase): AlertTransaction {
  const { id, description, date, origin } = transaction;
  return { id, description, amount, date: toLocalDateString(date), origin };
}

function findDuplicates(purchases: Purchase[], names: Names): Array<{ alert: DuplicateAlert; ids: string[] }> {
  const groups = groupEntries(
    purchases.filter(({ transaction }) => !transaction.isInstallment),
    ({ transaction, amount }) => normalizeMerchant(transaction.description) + "|" + amount.toFixed(2)
  );
  return Array.from(groups.entries())
    .filter(([, group]) => group.length >= 2)
    .map(([key, group]) => ({
      ids: group.map(({ transaction }) => transaction.id),
      alert: {
        type: "duplicate",
        id: "duplicate:" + key,
        impact: round2(group[0].amount * (group.length - 1)),
        ...categoryOf(group[0].transaction),
        amount: group[0].amount,
        count: group.length,
        merchant: normalizeMerchant(group[0].transaction.description),
        label: nameOf(names, group[0].transaction.description),
        transactions: group.map(toAlertTransaction),
      },
    }));
}

/** Média mensal por categoria, só dos meses com lançamento. */
function categoryAverages(history: SpendingEntry[]): Map<string, number> {
  const averages = new Map<string, number>();
  groupEntries(history, ({ transaction }) => categoryOf(transaction).categoryId).forEach((entries, categoryId) => {
    const months = new Set(entries.map(({ transaction: { date } }) => date.getFullYear() * 12 + date.getMonth())).size;
    if (months >= MIN_MONTHS_FOR_HISTORY) averages.set(categoryId, totalOf(entries) / months);
  });
  return averages;
}

function findUnusual(purchases: Purchase[], history: SpendingEntry[], names: Names): Array<{ alert: UnusualAlert; purchase: Purchase }> {
  const averages = categoryAverages(history);
  return purchases.flatMap((purchase) => {
    const category = categoryOf(purchase.transaction);
    const average = averages.get(category.categoryId) ?? 0;
    if (category.categoryId === UNCATEGORIZED_ID || average <= 0 || purchase.amount <= UNUSUAL_THRESHOLD * average) return [];
    return [{
      purchase,
      alert: {
        type: "unusual" as const,
        id: "unusual:" + purchase.transaction.id,
        impact: round2(purchase.amount - average),
        ...category,
        categoryAverage: round2(average),
        merchant: normalizeMerchant(purchase.transaction.description),
        label: nameOf(names, purchase.transaction.description),
        transaction: toAlertTransaction(purchase),
      },
    }];
  });
}

export interface AlertInput {
  /** Gasto do mês. */
  expenses: SpendingEntry[];
  /** Gasto dos 6 meses anteriores. */
  history: SpendingEntry[];
  budgets: Array<{ categoryId: string; amount: number }>;
  /** Nomes de exibição por chave de estabelecimento, de merchantNames. */
  names?: Map<string, string>;
}

export function buildAlerts({ expenses, history, budgets, names }: AlertInput): SpendingAlert[] {
  const purchases = perTransaction(expenses).filter(({ isRefund }) => !isRefund);
  const totals = new Map(totalsByCategory(expenses).map((category) => [category.categoryId, category]));
  const budgetAlerts = new Map<string, OverBudgetAlert>();
  for (const budget of budgets) {
    const category = totals.get(budget.categoryId);
    if (!category || budget.amount <= 0 || category.total <= budget.amount) continue;
    const { total: spent, ...info } = category;
    budgetAlerts.set(budget.categoryId, {
      type: "overBudget",
      id: "overBudget:" + budget.categoryId,
      impact: round2(spent - budget.amount),
      ...info,
      budgetAmount: budget.amount,
      spent,
      unusualTransactions: [],
    });
  }

  const duplicates = findDuplicates(purchases, names);
  const duplicatedIds = new Set(duplicates.flatMap(({ ids }) => ids));
  const unusualAlerts: UnusualAlert[] = [];
  for (const { alert, purchase } of findUnusual(purchases, history, names)) {
    if (duplicatedIds.has(purchase.transaction.id)) continue;
    const budgetAlert = budgetAlerts.get(alert.categoryId);
    if (budgetAlert) budgetAlert.unusualTransactions.push(alert.transaction);
    else unusualAlerts.push(alert);
  }

  const alerts: SpendingAlert[] = [
    ...Array.from(budgetAlerts.values()),
    ...unusualAlerts,
    ...duplicates.map(({ alert }) => alert),
  ];
  const uncategorized = totals.get(UNCATEGORIZED_ID);
  if (uncategorized && uncategorized.total > 0) {
    const { total, ...info } = uncategorized;
    const entries = expenses.filter(({ transaction }) => categoryOf(transaction).categoryId === UNCATEGORIZED_ID);
    alerts.push({ type: "uncategorized", id: "uncategorized", impact: total, ...info, count: countPurchases(entries) });
  }
  return alerts.sort((a, b) => b.impact - a.impact || a.id.localeCompare(b.id));
}
