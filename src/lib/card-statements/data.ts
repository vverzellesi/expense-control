import type { AuthContext } from "@/lib/auth-utils";
import { namedBillCard } from "@/lib/card-bill";
import { cycleDay, hasEffectiveChange, ruleFor, type CycleCard } from "@/lib/card-cycle";
import { withCycles } from "@/lib/card-cycle-data";
import prisma from "@/lib/db";
import { isCardBillPayment } from "@/lib/pluggy/rules";
import { canViewIncomes, isInSpace, visibleTransactions } from "@/lib/space-access";
import { buildSpendingLedger, isRefundTransaction, type SpendingTransaction } from "@/lib/spending";
import { amountsByType } from "@/lib/bill-composition";
import { loadForecast, matchesSchedule } from "./forecast";
import { matchBills, type BankLine } from "./bank";
import { buildStatement, civilDay, consecutive, debitKind, forecastCycle, monthKey, projectedCycle, projectedDue } from "./statements";
import type { CardLine, CardStatement, CardStatementsResponse, StatementItem } from "./types";

const DAY = 86400000;
const RECENT_DAYS = 90;
const IN_USE_DAYS = 365;

export async function listCards(ctx: AuthContext) {
  if (ctx.permissions && !ctx.permissions.canViewTransactions()) throw new Error("Forbidden");
  const owner = isInSpace(ctx) ? ctx.ownerFilter : { userId: ctx.userId, spaceId: null };
  const cards = await prisma.origin.findMany({
    where: { ...owner, type: "CREDIT_CARD" },
    select: {
      id: true, name: true, billingCycleDay: true, dueDateDay: true,
      creditLimit: true, rotativoRateMonth: true, parcelamentoRate: true, cetAnual: true,
    },
    orderBy: { name: "asc" },
  });
  return withCycles(ctx, cards);
}

type Card = Awaited<ReturnType<typeof listCards>>[number] & { inUse?: boolean };
type BankCard = CycleCard & { id: string; name: string };

interface Usage { recentCents: number; lastMovement: string | null; connected: boolean }

/**
 * Ordem de uso: maior gasto nos últimos 90 dias, cartão com conta conectada
 * como desempate, depois o movimento mais recente e o nome. Sem gasto em
 * 12 meses, o cartão deixa de estar em uso.
 */
export function rankByUsage<T extends { id: string; name: string }>(
  cards: T[], usage: Map<string, Usage>, today: string,
): Array<T & { inUse: boolean }> {
  const since = new Date(Date.parse(today) - IN_USE_DAYS * DAY).toISOString().slice(0, 10);
  const empty: Usage = { recentCents: 0, lastMovement: null, connected: false };
  const of = (card: T) => usage.get(card.name) ?? empty;
  return [...cards].sort((a, b) => {
    const x = of(a), y = of(b);
    return y.recentCents - x.recentCents || Number(y.connected) - Number(x.connected) ||
      (y.lastMovement ?? "").localeCompare(x.lastMovement ?? "") || a.name.localeCompare(b.name, "pt-BR");
  }).map(card => ({ ...card, inUse: !!of(card).lastMovement && of(card).lastMovement! >= since }));
}

export async function rankedCards(ctx: AuthContext, today = civilDay(new Date())) {
  const cards = await listCards(ctx);
  if (!cards.length) return [];
  const end = new Date(Date.parse(today) + DAY);
  const where = {
    ...visibleTransactions(ctx), ...(!isInSpace(ctx) && { spaceId: null }), origin: { in: cards.map(c => c.name) },
    deletedAt: null, investmentTransaction: null, type: "EXPENSE",
  };
  const [recent, latest, links] = await Promise.all([
    prisma.transaction.groupBy({
      by: ["origin"], _sum: { amount: true },
      where: { ...where, date: { gte: new Date(Date.parse(today) - RECENT_DAYS * DAY), lt: end } },
    }),
    prisma.transaction.groupBy({
      by: ["origin"], _max: { date: true },
      where: { ...where, date: { gte: new Date(Date.parse(today) - IN_USE_DAYS * DAY), lt: end } },
    }),
    // A conexão bancária é pessoal. No espaço, os cartões são cópias sem vínculo.
    isInSpace(ctx) ? [] : prisma.pluggyAccountLink.findMany({
      where: { userId: ctx.userId, enabled: true, accountType: "CREDIT", originId: { in: cards.map(c => c.id) } },
      select: { originId: true },
    }),
  ]);
  const usage = new Map<string, Usage>();
  for (const card of cards) {
    const sum = recent.find(row => row.origin === card.name)?._sum.amount ?? 0;
    const last = latest.find(row => row.origin === card.name)?._max.date;
    usage.set(card.name, {
      recentCents: Math.round(Math.abs(sum) * 100),
      lastMovement: last ? civilDay(last) : null,
      connected: links.some(link => link.originId === card.id),
    });
  }
  return rankByUsage(cards, usage, today);
}
interface BankData {
  origin: string;
  statements: CardStatement[];
  lines: BankLine[];
  updatedAt: string | null;
}

const transactionSelect = {
  id: true, type: true, amount: true, description: true, origin: true, date: true, isInstallment: true,
  categoryId: true, category: { select: { name: true, color: true } },
  isFixed: true, recurringExpenseId: true, installmentId: true, currentInstallment: true, totalInstallments: true,
  installment: { select: { startDate: true, totalInstallments: true } },
} as const;

// O livro classifica o gasto. Apenas a fatura define o valor, o sinal e o ciclo.
function details(tx: SpendingTransaction, kind: BankLine["kind"], refund = false): BankLine["details"] {
  const category = tx.category?.name;
  if (kind === "credit") return { category, refund };
  if (kind === "previous" || kind === "advance" || kind === "payment") return {};
  const current = tx.currentInstallment;
  const total = tx.totalInstallments ?? tx.installment?.totalInstallments;
  const installment = current && total && total > 1 && current <= total ? { current, total } : undefined;
  const segment = kind === "interest" || kind === "fee" ? "debtCost" :
    buildSpendingLedger({ transactions: [tx] }).expenses[0]?.segment;
  return {
    category, segment, installment,
    recurringId: tx.recurringExpenseId ?? undefined, installmentId: tx.installmentId ?? undefined,
  };
}

export async function readBank(ctx: AuthContext, cards: BankCard[]): Promise<BankData | null> {
  if (ctx.spaceId || isInSpace(ctx) || !cards.length) return null;
  const owner = { userId: ctx.userId, spaceId: null };
  const accounts = await prisma.pluggyAccountLink.findMany({
    where: { userId: ctx.userId, enabled: true, origin: owner },
    select: { id: true, originId: true, itemId: true, accountType: true, lastSuccessfulSyncAt: true },
  });
  const credit = accounts.filter(a => a.accountType === "CREDIT");
  const selected = credit.filter(a => cards.some(card => card.id === a.originId));
  if (selected.length !== 1) return null;
  const [account] = selected;
  const card = cards.find(c => c.id === account.originId)!;
  const sync = account.lastSuccessfulSyncAt;
  if (!sync) return null;
  const banks = accounts.filter(a => a.accountType === "BANK" && a.itemId && a.itemId === account.itemId &&
    a.lastSuccessfulSyncAt?.getTime() === sync.getTime());
  const [runs, records] = await Promise.all([
    credit.length === 1 ? prisma.pluggySyncRun.findMany({
      where: { userId: ctx.userId, startedAt: sync, status: { in: ["ok", "warning"] }, finishedAt: { not: null } },
      select: { startedAt: true, checks: true }, take: 2,
    }) : [],
    prisma.pluggyTransactionLink.findMany({
      where: {
        lastSeenAt: sync, disposition: { not: "superseded" },
        OR: [{ accountLinkId: account.id }, {
          accountLinkId: { in: banks.map(b => b.id) }, reasonCode: "bill_payment_debit",
        }],
        AND: [{ OR: [
          { transactionId: null },
          { transaction: { ...owner, deletedAt: null, investmentTransaction: null } },
          { disposition: "excluded", transaction: { ...owner, deletedAt: { not: null }, investmentTransaction: null } },
        ] }],
      },
      select: {
        accountLinkId: true, sourceStatus: true, sourceAmountCents: true, sourceDate: true, ledgerDate: true,
        sourceDescription: true, direction: true, currencyCode: true, creditKind: true, disposition: true,
        billId: true, reasonCode: true, transactionId: true, lastSeenAt: true, installmentNumber: true, totalInstallments: true,
        transaction: { select: { ...transactionSelect, userId: true, spaceId: true, deletedAt: true } },
      },
      orderBy: { sourceDate: "asc" },
    }),
  ]);

  const lines: BankLine[] = [];
  const debits: { cents: number; date: string }[] = [];
  const today = civilDay(new Date());
  const ids = new Set<string>();
  for (const row of records) {
    // A cópia descartada do livro não invalida a linha do extrato do próprio titular.
    const local = row.transaction;
    if (row.transactionId && (!local || local.spaceId !== null || local.userId !== ctx.userId ||
        (local.deletedAt && row.disposition !== "excluded"))) continue;
    const tx = local?.deletedAt ? null : local;
    if (row.disposition === "superseded" || row.lastSeenAt.getTime() !== sync.getTime()) continue;
    const sourceDate = civilDay(row.sourceDate);
    const cents = row.sourceAmountCents;
    if (row.accountLinkId !== account.id) {
      if (banks.some(b => b.id === row.accountLinkId) && row.reasonCode === "bill_payment_debit" &&
          row.sourceStatus === "POSTED" && row.disposition === "excluded" && row.direction === "DEBIT" &&
          row.currencyCode === "BRL" && sourceDate <= today) debits.push({ cents, date: sourceDate });
      continue;
    }
    if (tx && tx.origin !== card.name) continue;
    const { direction, billId } = row;
    if (direction !== "CREDIT" && direction !== "DEBIT") continue;
    const posted = row.sourceStatus === "POSTED";
    const pending = row.sourceStatus === "PENDING";
    const payment = direction === "CREDIT" && row.creditKind === "bill_payment";
    const advance = payment && /\b(?:PAGAMENTO ANTECIPADO|ANTECIPA[CÇ][AÃ]O (?:DE )?PAGAMENTO)\b/i.test(row.sourceDescription);
    const kind = direction === "DEBIT" ? debitKind(row.sourceDescription, !!tx?.isInstallment || !!row.installmentNumber)
      : advance ? "advance" : payment ? "payment" : "credit";
    const valid = row.currencyCode === "BRL" && cents > 0 && sourceDate <= today &&
      ["created", "adopted", "excluded", "pending"].includes(row.disposition);
    if (!billId && (!valid || !pending || (!payment && direction === "CREDIT" && row.creditKind !== "refund"))) continue;
    if (tx && ids.has(tx.id)) return null;
    if (tx) ids.add(tx.id);
    const localPurchase = tx?.type === "EXPENSE" && Math.round(Math.abs(tx.amount) * 100) === cents &&
      ["created", "adopted"].includes(row.disposition);
    const current = row.installmentNumber ?? (localPurchase ? tx.currentInstallment : null);
    const classification = {
      id: "", origin: card.name, date: row.ledgerDate, amount: cents / 100, categoryId: null,
      description: row.sourceDescription, type: "EXPENSE",
      ...(localPurchase || direction === "CREDIT" ? tx : null),
      isInstallment: kind === "installment", currentInstallment: current,
      totalInstallments: row.totalInstallments ?? (localPurchase ? tx.totalInstallments : null),
    };
    lines.push({
      details: details(classification, kind, row.creditKind === "refund"),
      billId, id: localPurchase ? tx.id : null, direction, cents, sourceDate, kind,
      description: tx?.description ?? row.sourceDescription,
      date: civilDay(tx?.date ?? row.ledgerDate), confirmed: valid && posted, pending,
    });
  }

  const updatedAt = civilDay(sync);
  const statements = runs.length === 1 && runs[0].startedAt.getTime() === sync.getTime()
    ? matchBills(runs[0].checks, lines, debits, updatedAt) : [];
  return { origin: card.name, lines, statements, updatedAt };
}

async function localEstimate(ctx: AuthContext, card: Card, start: string, today: string) {
  const rows = await prisma.transaction.findMany({
    where: {
      ...visibleTransactions(ctx), ...(!isInSpace(ctx) && { spaceId: null }), origin: card.name,
      deletedAt: null, investmentTransaction: null, type: canViewIncomes(ctx) ? { in: ["EXPENSE", "INCOME"] } : "EXPENSE",
      date: { gte: new Date(start), lt: new Date(Date.parse(today) + 2 * 86400000) },
      pluggyLinks: { none: {} },
    },
    select: { ...transactionSelect, updatedAt: true },
    orderBy: { date: "asc" },
  });
  const lines: BankLine[] = [];
  let updatedAt: string | null = null;
  for (const tx of rows) {
    const date = civilDay(tx.date);
    if (date < start || date > today || (tx.type !== "EXPENSE" && !isRefundTransaction(tx))) continue;
    const payment = isCardBillPayment(tx.description) || namedBillCard(tx.description, [card.name]);
    const day = civilDay(tx.updatedAt);
    if (!updatedAt || day > updatedAt) updatedAt = day;
    const kind = payment ? "payment" : tx.type === "EXPENSE" ? debitKind(tx.description, tx.isInstallment) : "credit";
    lines.push({
      details: details(tx, kind, kind === "credit"),
      id: tx.id, billId: null, sourceDate: date, date, description: tx.description,
      cents: Math.round(Math.abs(tx.amount) * 100), direction: tx.type === "EXPENSE" ? "DEBIT" : "CREDIT",
      kind,
      confirmed: false,
    });
  }
  return { lines, updatedAt };
}

type Base = Pick<CardStatementsResponse, "cards" | "shared" | "origin">;

const periodOf = (key: string) => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) });

/**
 * Sem mês na consulta, a fatura do cartão é a aberta: a do mês corrente, ou a
 * próxima quando a do mês já venceu, foi paga ou não existe.
 */
async function currentStatement(ctx: AuthContext, base: Base, card: Card, bank: BankData | null, today: string,
  withForecast = true) {
  const key = today.slice(0, 7);
  const next = cycleDay(key, 1, 1).slice(0, 7);
  const first = await statementFor(ctx, base, card, bank, key, today, withForecast);
  const done = (statement: CardStatement) => statement.status === "paid" || statement.dueDate < today;
  if (first.statement && !done(first.statement)) return first;
  const second = await statementFor(ctx, base, card, bank, next, today, withForecast);
  if (first.statement || second.statement) return second;
  const rule = ruleFor(card, key).dueDateDay;
  return rule && cycleDay(key, 0, rule) < today ? second : first;
}

export async function loadStatements(ctx: AuthContext, year: number | null, month: number | null, origin: string | null):
  Promise<CardStatementsResponse | null> {
  const today = civilDay(new Date());
  const cards = await rankedCards(ctx, today);
  const card = origin === null ? cards[0] : cards.find(c => c.name === origin);
  const base = { cards: cards.map(c => c.name), shared: isInSpace(ctx), origin: card?.name ?? null };
  if (!card) {
    return origin === null
      ? { ...base, statement: null, reason: "no_cards", period: year && month ? { year, month } : periodOf(today) }
      : null;
  }
  const bank = await readBank(ctx, [card]);
  return year && month
    ? statementFor(ctx, base, card, bank, monthKey(year, month), today)
    : currentStatement(ctx, base, card, bank, today);
}

/** Uma linha por cartão, com a fatura aberta dos que estão em uso. */
export async function loadCardLines(ctx: AuthContext): Promise<CardLine[]> {
  const today = civilDay(new Date());
  const cards = await rankedCards(ctx, today);
  const base = { cards: cards.map(c => c.name), shared: isInSpace(ctx), origin: null };
  return Promise.all(cards.map(async card => {
    const rates = { rotativoRateMonth: card.rotativoRateMonth, parcelamentoRate: card.parcelamentoRate, cetAnual: card.cetAnual };
    const line = { name: card.name, inUse: card.inUse, creditLimit: card.creditLimit, rates };
    if (!card.inUse) return { ...line, bill: null };
    const bank = await readBank(ctx, [card]);
    const { statement, period, ruleRegistered } = await currentStatement(ctx, { ...base, origin: card.name }, card, bank, today, false);
    const key = monthKey(period!.year, period!.month);
    const cycle = projectedCycle(card, key);
    return { ...line, bill: {
      period: period!,
      status: statement?.status ?? null,
      source: statement?.source ?? null,
      totalCents: statement?.totalCents ?? null,
      closingDate: statement ? statement.closingDate ?? (ruleRegistered ? cycle?.closingDate ?? null : null) : cycle?.closingDate ?? null,
      dueDate: statement?.dueDate ?? cycle?.dueDate ?? null,
    } };
  }));
}

async function statementFor(ctx: AuthContext, base: Base, card: Card, bank: BankData | null, key: string, today: string,
  withForecast = true): Promise<CardStatementsResponse> {
  const period = periodOf(key);
  // Com vigência cadastrada para este vencimento, as datas seguem a regra do usuário.
  const ruleRegistered = hasEffectiveChange(card, key);
  const closed = bank?.statements.find(b => b.dueDate.startsWith(key));
  const history = bank?.statements ?? [];
  const previous = (statement: CardStatement) => {
    const prior = history.find(b => consecutive(b.dueDate, statement.dueDate));
    return prior?.items.length
      ? { amounts: amountsByType(prior.items), partial: !!prior.differenceCents }
      : undefined;
  };
  if (closed) {
    return { ...base, period, ruleRegistered, statement: publicStatement(closed), previous: previous(closed), reason: null };
  }
  const missing = { ...base, period, ruleRegistered, statement: null, reason: bank ? "unverified" as const : "missing" as const };
  if (key < today.slice(0, 7)) return missing;

  // A consulta direta de um mês futuro precisa das mesmas parcelas observadas
  // na fatura aberta que a troca de vencimento dentro da previsão.
  const current = [0, 1, 2].map(offset => cycleDay(today.slice(0, 7), offset, 1).slice(0, 7))
    .filter(month => month <= key && !history.some(b => b.dueDate.startsWith(month)))
    .map(month => forecastCycle(card, month, today))
    .find(cycle => cycle !== null);
  const open = current ? await readOpen(ctx, card, bank, current, today) : null;
  const statement = open?.dueDate.startsWith(key) ? open : null;
  const forecast = withForecast ? await loadForecast(ctx, card, key, today, open, history, base.cards) : undefined;
  return statement
    ? { ...base, period, ruleRegistered, statement: publicStatement(statement), previous: previous(statement), forecast, reason: null }
    : { ...missing, forecast };
}

// Os vínculos de recorrência e série só servem à projeção no servidor.
function publicStatement(statement: CardStatement) {
  const clean = ({ recurringId, installmentId, ...item }: StatementItem) => item;
  return { ...statement, items: statement.items.map(clean), excluded: statement.excluded.map(clean) };
}

async function readOpen(ctx: AuthContext, card: Card, bank: BankData | null,
  cycle: NonNullable<ReturnType<typeof forecastCycle>>, today: string) {
  const key = cycle.dueDate.slice(0, 7);
  const previous = bank?.statements.find(b => consecutive(b.dueDate, cycle.dueDate));
  const lastPurchase = previous?.items.flatMap(item =>
    item.date && (item.kind === "purchase" || item.kind === "installment") ? [item.date] : []
  ).sort().pop();
  const due = projectedDue(card, key, bank?.statements.map(b => b.dueDate) ?? []);
  // Com regra divergente, não alocar compras avulsas pelo corte antigo.
  const local = due ? { lines: [], updatedAt: null } : await localEstimate(ctx, card, cycle.startDate, today);
  const latest = [bank?.updatedAt, local.updatedAt].filter((d): d is string => !!d).sort().pop();
  // Só a pendência efetivamente incluída na aberta substitui o registro local.
  const pending = buildStatement(cycle, today, bank?.lines ?? [], latest, lastPurchase);
  const pendingIds = new Set(pending?.items.map(item => item.installmentId));
  const observed = new Map<string, Parameters<typeof matchesSchedule>[0]>();
  for (const bill of bank?.statements ?? []) {
    if (bill.dueDate.slice(0, 7) >= key) continue;
    for (const item of bill.items) {
      if (!item.installmentId || !item.installment || item.kind !== "installment") continue;
      const last = observed.get(item.installmentId);
      if (!last || last.due < bill.dueDate) {
        observed.set(item.installmentId, { due: bill.dueDate, number: item.installment.current,
          total: item.installment.total, cents: item.cents });
      }
    }
  }
  const localLines = local.lines.filter(line => {
    const { installmentId, installment } = line.details ?? {};
    if (!installmentId || !installment || line.kind !== "installment") return true;
    if (pendingIds.has(installmentId)) return false;
    const last = observed.get(installmentId);
    return !last || matchesSchedule(last, {
      due: cycle.dueDate, number: installment.current, total: installment.total, cents: line.cents,
    });
  });
  const statement = localLines.length
    ? buildStatement(cycle, today, [...(bank?.lines ?? []), ...localLines], latest, lastPurchase)
    : pending;
  if (statement && due) {
    if (today > due) return null;
    statement.dueDate = due;
    for (const item of [...statement.items, ...statement.excluded]) item.outsideCycle = false;
    statement.closingDate = null;
    statement.startDate = null;
  }
  return statement;
}
