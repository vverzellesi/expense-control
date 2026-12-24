import type { AuthContext } from "@/lib/auth-utils";
import { forecastBills, type ForecastCycle } from "@/lib/bill-forecast";
import { billedCards } from "@/lib/card-bill";
import { ruleFor, type CycleCard } from "@/lib/card-cycle";
import prisma from "@/lib/db";
import { groupStandaloneParcels, type StandaloneParcel } from "@/lib/installment-schedule";
import { stripInstallmentMarker } from "@/lib/merchant-normalizer";
import { isCardBillPayment } from "@/lib/pluggy/rules";
import { isInSpace, visibleInstallments, visibleRecurring, visibleTransactions } from "@/lib/space-access";
import { changedSince, civilDay, consecutive, cycleDay, monthKey, projectedCycle, projectedDue } from "./statements";
import type { CardStatement, StatementItem } from "./types";

type Card = CycleCard & { id: string; name: string };
const month = (date: string) => date.slice(0, 7);
const cents = (amount: number) => Math.round(Math.abs(amount) * 100);
const newPurchase = (item: StatementItem) => item.kind === "purchase" && item.segment === "current" && !item.installment;

function horizon(card: Card, key: string, today: string, open: CardStatement | null, history: CardStatement[]) {
  const cycles: ForecastCycle[] = [];
  const dates = history.filter(b => b.source === "bank").map(b => b.dueDate).sort();
  const latest = dates.at(-1);
  const changed = latest ? projectedDue(card, month(cycleDay(month(latest), 1, 1)), dates) : null;
  const anchor = open ? (open.startDate && open.closingDate ? null : open.dueDate) : changed;
  for (let offset = 0; offset < 3; offset++) {
    const target = month(cycleDay(key, offset, 1));
    const current = open && month(open.dueDate) === target ? open : null;
    const observed = anchor && !changedSince(card, anchor, target) ? anchor : null;
    const day = observed ? Number(observed.slice(-2)) : ruleFor(card, target).dueDateDay;
    const rule = current ?? (observed ? null : projectedCycle(card, target));
    const due = rule?.dueDate ?? (day && day >= 1 && day <= 31 ? cycleDay(target, 0, day) : null);
    if (!due || (!current && (rule?.closingDate ?? due) < today)) break;
    const cycle: ForecastCycle = {
      ...(rule?.startDate && rule.closingDate
        ? { start: rule.startDate, closing: rule.closingDate }
        : { start: null, closing: null }),
      due, recordedCents: current?.totalCents,
      entries: current?.items.map(item => ({
        description: item.description, cents: item.cents, date: item.date ?? undefined,
        recurringId: item.recurringId, newPurchase: newPurchase(item),
      })) ?? [],
    };
    const prior = history.find(b => consecutive(b.dueDate, due));
    if (prior?.status === "partial" && prior.balanceCents && prior.balanceCents > 0 &&
        !current?.items.some(item => item.kind === "previous")) {
      cycle.carry = { cents: prior.balanceCents };
    }
    cycles.push(cycle);
  }
  return cycles;
}

// A parcela n pertence ao vencimento observado. As próximas avançam por número,
// inclusive quando o banco não informou a data de fechamento.
type Parcel = { due: string; number: number; total: number; cents: number };
type Anchor = Parcel & { description: string };

function monthIndex(date: string) {
  const [year, number] = date.split("-").map(Number);
  return year * 12 + number;
}

export function matchesSchedule(last: Parcel, next: Parcel) {
  const number = last.number + monthIndex(next.due) - monthIndex(last.due);
  // Um centavo de arredondamento não invalida a parcela gravada.
  return number > last.number && number === next.number && next.total === last.total &&
    Math.abs(last.cents - next.cents) <= 1;
}

function completeSeries(cycles: ForecastCycle[], series: Anchor[]) {
  series.sort((a, b) => b.due.localeCompare(a.due));
  for (const cycle of cycles) {
    const latest = series.find(p => month(p.due) <= month(cycle.due));
    if (!latest) continue;
    const number = latest.number + monthIndex(cycle.due) - monthIndex(latest.due);
    if (number <= latest.number || number > latest.total || series.some(p => p.number === number)) continue;
    cycle.entries.push({
      description: stripInstallmentMarker(latest.description), cents: latest.cents,
      installment: { number, total: latest.total }, scheduled: true, estimated: true,
    });
  }
}

export async function loadForecast(
  ctx: AuthContext, card: Card, key: string, today: string, open: CardStatement | null,
  history: CardStatement[], cardNames: string[],
): Promise<ReturnType<typeof forecastBills>> {
  if (ctx.permissions && !ctx.permissions.canViewTransactions()) throw new Error("Forbidden");
  const shared = isInSpace(ctx);
  const prior = history.filter(b => month(b.dueDate) < key && b.status !== "open" && (!shared || b.source !== "bank"))
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  if (shared && open?.source === "bank") return [];
  const cycles = horizon(card, key, today, open, prior);
  if (!cycles.length) return [];

  const owner = shared ? {} : { spaceId: null };
  const local = {
    ...visibleTransactions(ctx), ...owner, origin: card.name, type: "EXPENSE", deletedAt: null,
    investmentTransaction: null, pluggyLinks: { none: {} },
  };
  const last = cycles.map(c => c.closing).filter((date): date is string => !!date).pop();
  const [rules, scheduled] = await Promise.all([
    prisma.recurringExpense.findMany({
      where: {
        ...visibleRecurring(ctx), ...owner, origin: card.name, type: "EXPENSE", isActive: true,
        ...(shared && { AND: [{ OR: [{ transactions: { none: {} } }, { transactions: { some: local } }] }] }),
      },
      select: { id: true, description: true, defaultAmount: true, dayOfMonth: true },
    }),
    last ? prisma.transaction.findMany({
      where: {
        ...local,
        date: { gte: new Date(today), lt: new Date(Date.parse(last) + 2 * 86400000) },
        AND: [
          { OR: [{ recurringExpenseId: { not: null } }, { isInstallment: true }] },
          { OR: [{ installmentId: null }, { installment: { ...visibleInstallments(ctx), ...owner, origin: card.name } }] },
        ],
      },
      select: {
        date: true, description: true, amount: true, recurringExpenseId: true, installmentId: true,
        currentInstallment: true, totalInstallments: true, installment: { select: { totalInstallments: true } },
      },
    }) : [],
  ]);

  const groups = new Map<string, Anchor[]>();
  const loose: StandaloneParcel[] = [];
  function remember(anchor: Anchor, id?: string) {
    if (id) {
      // Em espaço compartilhado uma lacuna no grupo pode ser uma parcela privada.
      if (!shared) groups.set(id, [...(groups.get(id) ?? []), anchor]);
    } else {
      loose.push({
        id: String(loose.length), origin: card.name, description: anchor.description,
        date: new Date(anchor.due + "T12:00:00"), amount: anchor.cents / 100,
        currentInstallment: anchor.number, totalInstallments: anchor.total,
      });
    }
  }
  for (const bill of open ? [open, ...prior] : prior) {
    for (const item of bill.items) {
      if (!item.installment || item.cents <= 0 || item.kind !== "installment") continue;
      remember({ due: bill.dueDate, number: item.installment.current, total: item.installment.total,
        description: item.description, cents: item.cents }, item.installmentId);
    }
  }
  // As faturas chegam da mais recente para a mais antiga. Um agendamento
  // nunca substitui a referência observada, mesmo se vier primeiro na consulta.
  const observed = new Map(Array.from(groups, ([id, series]) => [id, series[0]] as const));
  const payment = (description: string) => isCardBillPayment(description) || billedCards(description, cardNames, card.name).length;
  for (const row of scheduled) {
    const date = civilDay(row.date);
    if (date <= today || payment(row.description)) continue;
    const cycle = cycles.find(c => c.start && date >= c.start && date <= c.closing);
    if (!cycle) continue;
    const number = row.currentInstallment;
    const total = row.installment?.totalInstallments ?? row.totalInstallments;
    const amount = cents(row.amount);
    if (number && total) {
      const anchor = { due: cycle.due, number, total, description: row.description, cents: amount };
      const last = row.installmentId && observed.get(row.installmentId);
      if (last && !matchesSchedule(last, anchor)) continue;
      remember(anchor, row.installmentId ?? undefined);
      cycle.entries.push({ date, description: stripInstallmentMarker(row.description), cents: amount,
        scheduled: true, installment: { number, total }, recurringId: row.recurringExpenseId ?? undefined });
    } else if (row.recurringExpenseId) {
      cycle.entries.push({ date, description: row.description, cents: amount, scheduled: true, recurringId: row.recurringExpenseId });
    }
  }
  for (const series of Array.from(groups.values())) completeSeries(cycles, series);
  for (const purchase of groupStandaloneParcels(loose)) {
    completeSeries(cycles, purchase.parcels.map(p => ({
      due: monthKey(p.date.getFullYear(), p.date.getMonth() + 1),
      number: p.currentInstallment!, total: purchase.totalInstallments,
      description: purchase.description, cents: cents(p.amount),
    })));
  }
  const recent = prior.slice(0, 3);
  const complete = recent.every((bill, i) => bill.source === "bank" && bill.items.length && bill.differenceCents === 0 &&
    !bill.items.some(item => item.kind === "purchase" && !item.segment) &&
    (!i || consecutive(bill.dueDate, recent[i - 1].dueDate)));
  return forecastBills({
    cardId: card.id, cardName: card.name, cardNames, cycles,
    recurring: rules.filter(r => !payment(r.description)).map(r => ({
      id: r.id, description: r.description, dayOfMonth: r.dayOfMonth, cents: cents(r.defaultAmount), isActive: true,
    })),
    historyCents: complete ? recent.map(b => b.items.reduce((sum, item) => sum + (newPurchase(item) ? item.cents : 0), 0)) : [],
  });
}
