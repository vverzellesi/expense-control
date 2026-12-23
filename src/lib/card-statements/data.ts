import type { AuthContext } from "@/lib/auth-utils";
import { namedBillCard } from "@/lib/card-bill";
import prisma from "@/lib/db";
import { isCardBillPayment } from "@/lib/pluggy/rules";
import { canViewIncomes, isInSpace, visibleTransactions } from "@/lib/space-access";
import { isRefundTransaction } from "@/lib/spending";
import { matchBills, type BankLine } from "./bank";
import { buildStatement, civilDay, consecutive, debitKind, forecastCycle, monthKey, projectedDue } from "./statements";
import type { CardStatement, CardStatementsResponse } from "./types";

export async function listCards(ctx: AuthContext) {
  if (ctx.permissions && !ctx.permissions.canViewTransactions()) throw new Error("Forbidden");
  const owner = isInSpace(ctx) ? ctx.ownerFilter : { userId: ctx.userId, spaceId: null };
  return prisma.origin.findMany({
    where: { ...owner, type: "CREDIT_CARD" },
    select: { id: true, name: true, billingCycleDay: true, dueDateDay: true },
    orderBy: { name: "asc" },
  });
}

type Card = Awaited<ReturnType<typeof listCards>>[number];
interface BankData {
  origin: string;
  statements: CardStatement[];
  lines: BankLine[];
  updatedAt: string | null;
}

const transactionSelect = {
  id: true, type: true, amount: true, description: true, origin: true, date: true, isInstallment: true,
} as const;

export async function readBank(ctx: AuthContext, cards: Card[]): Promise<BankData | null> {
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
        billId: true, reasonCode: true, transactionId: true, lastSeenAt: true, installmentNumber: true,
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
    lines.push({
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
    select: {
      ...transactionSelect, updatedAt: true, categoryId: true, category: { select: { name: true, color: true } },
      isFixed: true, recurringExpenseId: true,
    },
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
    lines.push({
      id: tx.id, billId: null, sourceDate: date, date, description: tx.description,
      cents: Math.round(Math.abs(tx.amount) * 100), direction: tx.type === "EXPENSE" ? "DEBIT" : "CREDIT",
      kind: payment ? "payment" : tx.type === "EXPENSE" ? debitKind(tx.description, tx.isInstallment) : "credit",
      confirmed: false,
    });
  }
  return { lines, updatedAt };
}

export async function loadStatements(ctx: AuthContext, year: number, month: number, origin: string | null):
  Promise<CardStatementsResponse | null> {
  const cards = await listCards(ctx);
  const card = origin === null ? cards[0] : cards.find(c => c.name === origin);
  const base = { cards: cards.map(c => c.name), shared: isInSpace(ctx), origin: card?.name ?? null };
  if (!card) return origin === null ? { ...base, statement: null, reason: "no_cards" } : null;
  const key = monthKey(year, month);
  const bank = await readBank(ctx, [card]);
  const closed = bank?.statements.find(b => b.dueDate.startsWith(key));
  if (closed) return { ...base, statement: closed, reason: null };

  const today = civilDay(new Date());
  const cycle = forecastCycle(card, key, today);
  if (cycle) {
    const previous = bank?.statements.find(b => consecutive(b.dueDate, cycle.dueDate));
    const lastPurchase = previous?.items.flatMap(item =>
      item.date && (item.kind === "purchase" || item.kind === "installment") ? [item.date] : []
    ).sort().pop();
    const due = projectedDue(card, key, bank?.statements.map(b => b.dueDate) ?? []);
    // Com regra divergente, não alocar compras avulsas pelo corte antigo.
    const local = due ? { lines: [], updatedAt: null } : await localEstimate(ctx, card, cycle.startDate, today);
    const latest = [bank?.updatedAt, local.updatedAt].filter((d): d is string => !!d).sort().pop();
    const statement = buildStatement(cycle, today, [...(bank?.lines ?? []), ...local.lines], latest, lastPurchase);
    if (statement && due) {
      if (today > due) return { ...base, statement: null, reason: "unverified" };
      statement.dueDate = due;
      for (const item of [...statement.items, ...statement.excluded]) item.outsideCycle = false;
      statement.closingDate = null;
      statement.startDate = null;
    }
    if (statement) return { ...base, statement, reason: null };
  }
  return { ...base, statement: null, reason: bank ? "unverified" : "missing" };
}
