/** Regras de exibição da Visão do mês. Sem busca e sem React. */
import { compareMonths, monthName, shiftMonth, type MonthValue } from "@/components/common/month";
import type { CardStatementsResponse } from "@/lib/card-statements/types";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import { MONTH_LABELS, UNCATEGORIZED_ID } from "@/lib/constants";
import { merchantLabel } from "@/lib/merchant-display";
import type { SpendingAlert } from "@/lib/spending-views/alerts";
import type { ExploreGroupRow } from "@/lib/spending-views/explore";
import type { CalendarOverview, MonthOverview } from "@/lib/spending-views/month";
import { formatCurrency } from "@/lib/utils";

export interface Today extends MonthValue {
  day: number;
}

const pad = (value: number) => String(value).padStart(2, "0");
const isoDay = ({ year, month }: MonthValue, day: number) => `${year}-${pad(month)}-${pad(day)}`;
const toCents = (value: number) => Math.round(value * 100);
const sumAmounts = (values: number[]) => values.reduce((cents, value) => cents + toCents(value), 0) / 100;

export const todayIso = (today: Today) => isoDay(today, today.day);

/** "2026-12-26" vira "26/12". */
export const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

export const isCurrentMonth = (period: MonthValue, today: Today) => compareMonths(period, today) === 0;
export const lastDayOf = ({ month, year }: MonthValue) => new Date(year, month, 0).getDate();

/** Mês do endereço. Ausente, inválido ou futuro, vale o mês atual. */
export function periodFromParams(params: Pick<URLSearchParams, "get">, today: Today): MonthValue {
  const month = Number(params.get("month"));
  const year = Number(params.get("year"));
  const valid = Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(year) && year >= 1900;
  if (!valid || compareMonths({ month, year }, today) > 0) return { month: today.month, year: today.year };
  return { month, year };
}

export const monthQuery = ({ month, year }: MonthValue) => `month=${month}&year=${year}`;

export function spendingHref(period: MonthValue, filter: { categoryId?: string; merchant?: string } = {}): string {
  const params = new URLSearchParams(monthQuery(period));
  if (filter.categoryId) params.set("categoryId", filter.categoryId);
  if (filter.merchant) params.set("merchant", filter.merchant);
  return `/gastos?${params}`;
}

export const reviewHref = (period: MonthValue) =>
  `/transactions?categoryId=${UNCATEGORIZED_ID}&type=EXPENSE&${monthQuery(period)}`;

/** No mês atual a lista para em hoje, para somar o mesmo que o número principal. */
export function exploreUrl(level: "category" | "merchant", period: MonthValue, today: Today): string {
  const range = isCurrentMonth(period, today)
    ? `startDate=${isoDay(period, 1)}&endDate=${isoDay(period, today.day)}`
    : monthQuery(period);
  return `/api/spending/explore?${range}&level=${level}&seriesMonths=0`;
}

export const hasPreviousSpending = ({ comparison }: MonthOverview) =>
  comparison.previousMonth.expense !== 0 || comparison.expense.previous !== 0;

export function isEmptyMonth({ totals, refunds, comparison }: MonthOverview): boolean {
  return totals.expense === 0 && !totals.income && refunds.count === 0 && comparison.expense.current === 0;
}

/** Como "novembro até o dia 23", ou undefined sem gasto no mês anterior. */
export function previousLabel(overview: MonthOverview): string | undefined {
  if (!hasPreviousSpending(overview)) return undefined;
  const { basis, previousMonth, previousThroughDay } = overview.comparison;
  return basis === "sameDay"
    ? `${monthName(previousMonth)} até o dia ${previousThroughDay}`
    : `${monthName(previousMonth)} inteiro`;
}

/** Nome no meio da frase. Mantém siglas, como PIX. */
function inSentence({ categoryId, categoryName }: { categoryId: string; categoryName: string }): string {
  if (categoryId === UNCATEGORIZED_ID) return "gastos sem categoria";
  const isAcronym = categoryName.length > 1 && categoryName[1] !== categoryName[1].toLowerCase();
  return isAcronym ? categoryName : categoryName.charAt(0).toLowerCase() + categoryName.slice(1);
}

/** Frase de regra fixa: a diferença e as duas categorias que mais pesaram nela. */
export function monthSentence(overview: MonthOverview): { lead: string; rest: string } {
  const { comparison, drivers, period } = overview;
  const { difference } = comparison.expense;
  const { previousMonth } = comparison;

  if (!hasPreviousSpending(overview)) {
    const [largest] = drivers;
    const none = `Não há gastos em ${monthName(previousMonth)} para comparar.`;
    if (!largest || largest.current <= 0) return { lead: "", rest: none };
    return {
      lead: `${formatCurrency(largest.current)} em ${inSentence(largest)}`,
      rest: `, a maior categoria. ${none}`,
    };
  }

  const year = previousMonth.year === period.year ? "" : ` de ${previousMonth.year}`;
  const until = comparison.basis === "sameDay" ? ` até o dia\u00a0${comparison.previousThroughDay}` : "";
  const reference = ` que em ${monthName(previousMonth)}${year}${until}.`;
  if (difference === 0) return { lead: "O mesmo valor", rest: reference };

  // drivers já vem da maior para a menor diferença. Só explica quem foi na mesma direção.
  const names = drivers
    .filter((driver) => Math.sign(driver.difference) === Math.sign(difference))
    .slice(0, 2)
    .map(inSentence);
  const change = difference > 0 ? "alta" : "queda";
  const reason =
    names.length === 2
      ? ` As maiores ${change}s foram em ${names[0]} e ${names[1]}.`
      : names.length === 1
        ? ` A maior ${change} foi em ${names[0]}.`
        : "";
  return {
    lead: `${formatCurrency(Math.abs(difference))} a ${difference > 0 ? "mais" : "menos"}`,
    rest: reference + reason,
  };
}

/** Acumulados do gráfico. O mês anterior inteiro vem da resposta do próprio mês, quando já chegou. */
export function chartSeries(overview: MonthOverview, previousOverview?: MonthOverview) {
  const numbers = (values: Array<number | null>) => values.filter((value): value is number => value !== null);
  return {
    current: numbers(overview.daily.map(({ current }) => current)),
    previous: hasPreviousSpending(overview)
      ? numbers(
          previousOverview
            ? previousOverview.daily.map(({ current }) => current)
            : overview.daily.map(({ previous }) => previous)
        )
      : undefined,
  };
}

/**
 * Categorias com gasto em algum dos dois períodos, as maiores primeiro, até limit.
 * Sem categoria fica por último e aparece sempre: é onde está o "Revisar".
 */
export function categoryRows(rows: ExploreGroupRow[], limit = Infinity): ExploreGroupRow[] {
  const visible = rows.filter(({ comparison }) => comparison.current !== 0 || comparison.previous !== 0);
  return [
    ...visible.filter(({ key }) => key !== UNCATEGORIZED_ID).slice(0, limit),
    ...visible.filter(({ key }) => key === UNCATEGORIZED_ID),
  ];
}

/**
 * Parte do gasto na categoria chamada Empresa. null sem gasto nela.
 * As duas partes somam o total do mês, que não muda.
 */
export function companySplit({ categories, totals }: Pick<CalendarOverview, "categories" | "totals">) {
  const company = categories.find(({ name }) => name.trim().toLocaleLowerCase("pt-BR") === "empresa");
  if (!company || company.total <= 0) return null;
  return { personal: (toCents(totals.expense) - toCents(company.total)) / 100, company: company.total };
}

export const STATUS_LABELS = {
  confirmed: "Confirmado",
  projected: "Previsto",
  missing: "Sem lançamento",
} as const;

export interface DueItem {
  status?: keyof typeof STATUS_LABELS;
  id: string;
  title: string;
  /** Como "Fixa" ou "Parcela 4 de 10". */
  kind: string;
  /** AAAA-MM-DD */
  date: string;
  amount: number;
}

const KIND_LABELS = { fixed: "Fixa", subscription: "Assinatura", installment: "Parcela" } as const;

/** Previsão de consumo. As hipóteses ficam separadas e não reduzem o gasto registrado. */
export function dueThisMonth(
  commitments: CommitmentsResponse,
  today: Today
): { total: number; items: DueItem[] } {
  const { currentMonth, months, installments, subscriptions, fixed, unlinkedCharges, forecast } = commitments;
  const month = months.find((item) => item.month === currentMonth);
  const asOf = forecast?.asOf ?? isoDay(today, today.day);
  const inMonth = (date: string) => date.startsWith(currentMonth);
  const review = new Set(forecast?.reviews?.map(({ recurringId }) => recurringId));
  const estimate = (date: string) => date < asOf ? "missing" as const : "projected" as const;
  const items: DueItem[] = [];
  for (const { id, description, totalInstallments, parcels } of installments) {
    for (const { number, date, amount, status } of parcels) {
      if (status === "charged" || !inMonth(date) || amount <= 0) continue;
      items.push({
        id: `${id}:${number}`, title: description, kind: `Parcela ${number} de ${totalInstallments}`,
        date, amount, status: status === "recorded" ? "confirmed" : estimate(date),
      });
    }
  }
  for (const { id, description, classification, nextChargeDate, monthlyAmount, charges } of [...subscriptions, ...fixed]) {
    if (review.has(id)) continue;
    const kind = KIND_LABELS[classification.kind];
    const recorded = charges?.filter(({ date }) => inMonth(date));
    if (recorded?.length) {
      recorded.forEach(({ date, amount, isInstallment }, index) => {
        if (!isInstallment && date > asOf) items.push({ id: `${id}:${index}`, title: description, kind, date, amount, status: "confirmed" });
      });
    } else if (inMonth(nextChargeDate)) {
      items.push({ id, title: description, kind, date: nextChargeDate, amount: monthlyAmount, status: estimate(nextChargeDate) });
    }
  }
  for (const { transactionId, description, kind, date, amount } of unlinkedCharges) {
    if (inMonth(date) && date > asOf) {
      items.push({ id: transactionId, title: description, kind: KIND_LABELS[kind], date, amount, status: "confirmed" });
    }
  }
  return {
    total: forecast?.minimum ?? (month ? (toCents(month.total) - toCents(month.charged)) / 100 : 0),
    items: items.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount),
  };
}

/** Aviso de prazo. null quando faltam mais de dois dias. */
export function dueNotice(date: string, today: Today): string | null {
  const [year, month, day] = date.split("-").map(Number);
  const days = Math.round(
    (Date.UTC(year, month - 1, day) - Date.UTC(today.year, today.month - 1, today.day)) / 86_400_000
  );
  if (days < 0) return "sem lançamento";
  if (days === 0) return "vence hoje";
  if (days === 1) return "vence amanhã";
  return days === 2 ? "vence em 2 dias" : null;
}

/**
 * Estimativa do gasto no fim do mês: gasto até hoje, mais o que já está lançado para depois de hoje,
 * mais os compromissos previstos que ainda não têm lançamento. Os compromissos já lançados
 * para depois de hoje estão nos lançamentos futuros e não entram duas vezes.
 */
export function monthEndEstimate(
  { totals }: Pick<MonthOverview, "totals">,
  due: { total: number; items: DueItem[] }
) {
  const launched = sumAmounts(due.items.filter(({ status }) => status === "confirmed").map(({ amount }) => amount));
  const commitments = Math.max(0, (toCents(due.total) - toCents(launched)) / 100);
  return {
    toDate: totals.expense,
    scheduled: totals.expenseScheduled,
    commitments,
    total: sumAmounts([totals.expense, totals.expenseScheduled, commitments]),
  };
}

export type StatementReply = Pick<CardStatementsResponse, "origin" | "statement" | "reason">;

export function statementsUrl(period: MonthValue, origin?: string | null) {
  return `/api/bills/statements?${monthQuery(period)}${origin ? `&origin=${encodeURIComponent(origin)}` : ""}`;
}

/** A fatura que vence neste mês vale até vencer ou ser paga. */
export const isBillStillDue = ({ statement }: StatementReply, today: Today) =>
  !!statement && statement.status !== "paid" && statement.dueDate >= todayIso(today);

/** Pedido da fatura do mês seguinte, do mesmo cartão. null enquanto a do mês ainda vale. */
export function nextStatementUrl(reply: StatementReply | undefined, today: Today): string | null {
  if (!reply?.origin || isBillStillDue(reply, today)) return null;
  return statementsUrl(shiftMonth(today, 1), reply.origin);
}

/** Como "Até agora · fecha em 03/01 · vence em 10/01". */
export function statementLine({ status, closingDate, dueDate }: NonNullable<StatementReply["statement"]>) {
  const open = status === "open";
  return [
    open ? "Até agora" : "Fechada",
    open && closingDate && `fecha em ${dayMonth(closingDate)}`,
    `vence em ${dayMonth(dueDate)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "2026-12-26" vira "26 dez". */
export function shortDay(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${pad(day)} ${MONTH_LABELS[month - 1].toLowerCase()}`;
}

export interface AlertView {
  id: string;
  title: string;
  description: string;
  impact: number;
  impactLabel: string;
  categoryName: string;
  href: string;
}

const listDays = (days: string[]) =>
  days.length < 2 ? days.join("") : `${days.slice(0, -1).join(", ")} e ${days[days.length - 1]}`;

/**
 * Alertas na ordem da API, do maior para o menor impacto. "Sem categoria" fica de fora:
 * já aparece com "Revisar" na lista de categorias.
 */
export function alertViews(alerts: SpendingAlert[], period: MonthValue): AlertView[] {
  return alerts.flatMap((alert): AlertView[] => {
    const base = { id: alert.id, impact: alert.impact, categoryName: alert.categoryName };
    switch (alert.type) {
      case "overBudget": {
        const unusual = alert.unusualTransactions.length;
        const extra = unusual === 0 ? "" : unusual === 1 ? ", com 1 compra incomum" : `, com ${unusual} compras incomuns`;
        return [{
          ...base,
          title: alert.categoryName,
          description: `Orçamento de ${formatCurrency(alert.budgetAmount)}${extra}`,
          impactLabel: "acima do limite",
          href: spendingHref(period, { categoryId: alert.categoryId }),
        }];
      }
      case "unusual":
        return [{
          ...base,
          title: alert.label ?? merchantLabel(alert.merchant),
          description: `Compra de ${formatCurrency(alert.transaction.amount)}. ${alert.categoryName} costuma somar ${formatCurrency(alert.categoryAverage)} por mês`,
          impactLabel: "acima da média",
          href: spendingHref(period, { merchant: alert.merchant }),
        }];
      case "duplicate": {
        const days = Array.from(new Set(alert.transactions.map(({ date }) => date).sort())).map((date) => String(Number(date.slice(8))));
        return [{
          ...base,
          title: alert.label ?? merchantLabel(alert.merchant),
          description: `${alert.count} cobranças iguais de ${formatCurrency(alert.amount)}, ${days.length > 1 ? "dias" : "dia"} ${listDays(days)}`,
          impactLabel: "talvez repetido",
          href: spendingHref(period, { merchant: alert.merchant }),
        }];
      }
      default:
        return [];
    }
  });
}

/**
 * Compromisso que pode já ter sido pago por outro lançamento do mês, em uma frase.
 * O impacto é o valor que a previsão maior somaria a mais.
 */
export function commitmentReviewViews(commitments: CommitmentsResponse | undefined): AlertView[] {
  const reviews = commitments?.forecast?.reviews;
  if (!commitments || !reviews) return [];
  const recurring = [...commitments.fixed, ...commitments.subscriptions];
  return reviews.map(({ recurringId, amount, method, recordedDate, recordedAmount }) => {
    const item = recurring.find(({ id }) => id === recurringId);
    const title = item ? merchantLabel(item.description) : "Compromisso";
    const paid = method === "boleto" ? "boleto" : "lançamento";
    return {
      id: "review:" + recurringId,
      title,
      description: `Pode ser o ${paid} de ${formatCurrency(recordedAmount)} de ${dayMonth(recordedDate)}, já no gasto`,
      impact: amount,
      impactLabel: "talvez já pago",
      categoryName: item?.categoryName ?? title,
      href: "/compromissos",
    };
  });
}

/** "Vale conferir": alertas do gasto e compromissos em revisão, do maior para o menor impacto. */
export function checkViews(alerts: SpendingAlert[], period: MonthValue, commitments?: CommitmentsResponse): AlertView[] {
  return [...alertViews(alerts, period), ...commitmentReviewViews(commitments)].sort(
    (a, b) => b.impact - a.impact || a.id.localeCompare(b.id)
  );
}

/**
 * Nomes de exibição de uma lista. Se dois itens diferentes ficam com o mesmo nome, cada um
 * leva o texto original para que dê para distinguir.
 */
export function distinctLabels(items: Array<{ label: string; original: string }>): Array<{ label: string; original?: string }> {
  const seen = new Map<string, number>();
  items.forEach(({ label }) => seen.set(label, (seen.get(label) ?? 0) + 1));
  return items.map(({ label, original }) => (seen.get(label)! > 1 ? { label, original } : { label }));
}
