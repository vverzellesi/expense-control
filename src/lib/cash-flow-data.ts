import { withCycles } from "@/lib/card-cycle-data";
import { readBank as readCardStatements } from "./card-statements/data";
import type { AuthContext } from "./auth-utils";
import { buildCashFlow, cashDay, type BankRecord, type CashInput } from "./cash-flow";
import prisma from "./db";
import { canViewIncomes, canViewInvestments, seesOnlyOwn, visibleTransactions } from "./space-access";
import { isPendingCardEntry } from "./spending";
import { loadVisibleSpending } from "./spending-views/access";

type Period = CashInput["period"];
const dayMs = 86400000;

// Meia-noite civil, inclusive na série histórica com horário de verão.
function midnight(day: string) {
  const standard = new Date(day + "T03:00:00Z");
  const earlier = new Date(standard.getTime() - 3600000);
  return cashDay(earlier) === day ? earlier : standard;
}

function nextDay(day: string) {
  return midnight(new Date(Date.parse(day) + dayMs).toISOString().slice(0, 10));
}

async function readBank(ctx: AuthContext, period: Period, cardOrigins: Parameters<typeof readCardStatements>[1]) {
  const cards = new Set(cardOrigins.map((card) => card.name));
  const owner = { userId: ctx.userId, spaceId: null };
  const accounts = await prisma.pluggyAccountLink.findMany({
    where: { userId: ctx.userId, origin: owner, accountType: { in: ["BANK", "CREDIT"] } },
    select: {
      id: true,
      itemId: true,
      accountType: true,
      origin: { select: { name: true } },
      enabled: true,
      syncFrom: true,
      lastSuccessfulSyncAt: true,
      replacesAccountLinkId: true,
    },
  });
  const banks = accounts
    .filter((link) => link.accountType === "BANK")
    .map((link) => ({
      id: link.id,
      name: link.origin.name,
      itemId: link.itemId,
      enabled: link.enabled,
      syncFrom: cashDay(link.syncFrom),
      updated: link.lastSuccessfulSyncAt && cashDay(link.lastSuccessfulSyncAt),
      replacesAccountLinkId: link.replacesAccountLinkId,
    }));
  const records: BankRecord[] = [];
  const mirrors: CashInput["mirrors"] = [];
  if (!banks.length) return { banks, records, mirrors, calendar: null };

  const byId = new Map(accounts.map((account) => [account.id, account]));
  // Margem do pareamento de faturas em pluggy/rules. Só o espelho pode
  // ficar fora do mês. Nunca entrar com a cópia local no total do extrato.
  const links = await prisma.pluggyTransactionLink.findMany({
    where: {
      accountLinkId: { in: accounts.map((account) => account.id) },
      sourceDate: {
        gte: new Date(midnight(period.start).getTime() - 4 * dayMs),
        lt: new Date(nextDay(period.end).getTime() + 4 * dayMs),
      },
      disposition: { not: "superseded" },
      AND: [
        { OR: [{ transactionId: null }, { transaction: owner }] },
        { OR: [{ accountLink: { accountType: "BANK" } }, { creditKind: "bill_payment", direction: "CREDIT" }] },
      ],
    },
    select: {
      accountLinkId: true,
      transactionId: true,
      providerId: true,
      sourceDate: true,
      sourceStatus: true,
      sourceDescription: true,
      sourceAmountCents: true,
      currencyCode: true,
      direction: true,
      reasonCode: true,
      disposition: true,
      creditKind: true,
      transaction: { select: { type: true, investmentTransaction: { select: { type: true } } } },
    },
    orderBy: [{ lastSeenAt: "desc" }, { firstSeenAt: "desc" }],
  });
  for (const { transaction, creditKind, sourceDate, ...row } of links) {
    const account = byId.get(row.accountLinkId);
    const date = cashDay(sourceDate);
    if (!account || row.disposition === "superseded") continue;
    if (account.accountType === "CREDIT") {
      if (
        creditKind === "bill_payment" &&
        row.direction === "CREDIT" &&
        row.sourceStatus === "POSTED" &&
        row.currencyCode === "BRL" &&
        cards.has(account.origin.name) &&
        period.through &&
        date <= period.through
      ) {
        mirrors.push({ itemId: account.itemId, origin: account.origin.name, date, cents: row.sourceAmountCents });
      }
    } else if (account.accountType === "BANK" && date >= period.start && date <= period.end) {
      records.push({
        ...row,
        sourceDate: date,
        type: transaction?.type ?? null,
        investment: transaction?.investmentTransaction?.type ?? null,
        bill: null,
      });
    }
  }

  const ids = records.flatMap((row) => (row.direction === "DEBIT" && row.transactionId ? [row.transactionId] : []));
  const paymentsInBank = records.filter(
    (row) =>
      row.direction === "DEBIT" &&
      row.sourceStatus === "POSTED" &&
      row.reasonCode === "bill_payment_debit" &&
      row.disposition === "excluded" &&
      row.currencyCode === "BRL"
  );
  const [payments, ledger, documents] = await Promise.all([
    ids.length
      ? prisma.billPayment.findMany({
          where: {
            userId: ctx.userId,
            OR: [{ entryTransactionId: { in: ids } }, { linkedTransactionId: { in: ids } }],
          },
          select: {
            entryTransactionId: true,
            linkedTransactionId: true,
            origin: true,
            billYear: true,
            billMonth: true,
          },
        })
      : [],
    period.through && records.length
      ? loadVisibleSpending(ctx, midnight(period.start), new Date(nextDay(period.through).getTime() - 1))
      : null,
    paymentsInBank.length && accounts.some((link) => link.accountType === "CREDIT" && link.enabled)
      ? readCardStatements(ctx, cardOrigins)
      : null,
  ]);

  // A visão de faturas só marca paidDate após conciliar documento, crédito
  // e débito no mesmo banco. Não associar dois débitos iguais ao mesmo ciclo.
  if (documents) {
    for (const statement of documents.statements) {
      if (!statement.paidDate || !statement.paidCents) continue;
      const matches = paymentsInBank.filter(
        (row) => row.sourceDate === statement.paidDate && row.sourceAmountCents === statement.paidCents
      );
      if (matches.length !== 1) continue;
      const [year, month] = statement.dueDate.split("-").map(Number);
      matches[0].bill = {
        origin: documents.origin,
        year,
        month,
        confirmed: true,
        purchases: statement.items.flatMap((item) =>
          item.id && item.date && (item.kind === "purchase" || item.kind === "installment")
            ? [{ date: item.date, description: item.description, cents: item.cents }]
            : []
        ),
      };
    }
  }
  for (const row of records) {
    if (row.bill || !row.transactionId || row.direction !== "DEBIT") continue;
    const matches = payments.filter(
      (p) =>
        cards.has(p.origin) &&
        (p.entryTransactionId === row.transactionId || p.linkedTransactionId === row.transactionId)
    );
    if (matches.length === 1) {
      const { origin, billMonth: month, billYear: year } = matches[0];
      row.bill = { origin, month, year, confirmed: true };
    }
  }
  const calendar =
    ledger?.expenses.map(({ transaction, amount }) => ({
      date: cashDay(transaction.date),
      origin: transaction.origin,
      description: transaction.description,
      card: cards.has(transaction.origin),
      pending: isPendingCardEntry(transaction),
      cents: Math.round(amount * 100),
    })) ?? null;
  return { banks, records, mirrors, calendar };
}

export async function loadCashFlow(ctx: AuthContext, period: Period) {
  if (ctx.permissions && !ctx.permissions.canViewTransactions()) throw new Error("Forbidden");
  const shared = ctx.spaceId !== null;
  if (
    shared
      ? !("spaceId" in ctx.ownerFilter) || ctx.ownerFilter.spaceId !== ctx.spaceId || !ctx.permissions
      : !("userId" in ctx.ownerFilter) || ctx.ownerFilter.userId !== ctx.userId
  )
    throw new Error("Forbidden");
  const owner = shared ? { spaceId: ctx.spaceId } : { userId: ctx.userId, spaceId: null };
  const [origins, entries] = await Promise.all([
    prisma.origin.findMany({
      where: owner,
      select: { id: true, name: true, type: true, billingCycleDay: true, dueDateDay: true },
      orderBy: { name: "asc" },
    }),
    prisma.transaction.findMany({
      where: {
        ...visibleTransactions(ctx),
        ...owner,
        deletedAt: null,
        pluggyLinks: { none: {} },
        date: { gte: midnight(period.start), lt: nextDay(period.end) },
        ...(!canViewIncomes(ctx) && { type: "EXPENSE" }),
        ...(!canViewInvestments(ctx) && { investmentTransaction: null }),
      },
      select: { date: true, description: true, type: true, amount: true, origin: true },
      orderBy: { date: "asc" },
    }),
  ]);
  const cardOrigins = origins.filter((origin) => origin.type === "CREDIT_CARD");
  const cards = new Set(cardOrigins.map((origin) => origin.name));
  const manual = entries
    .filter((row) => !cards.has(row.origin))
    .map((row) => ({
      account: row.origin,
      date: cashDay(row.date),
      description: row.description,
      type: row.type,
      amount: row.amount,
    }));
  const bank =
    shared || seesOnlyOwn(ctx) || !canViewIncomes(ctx) || !canViewInvestments(ctx)
      ? { banks: [], records: [], mirrors: [], calendar: null }
      : await readBank(ctx, period, await withCycles(ctx, cardOrigins));
  return buildCashFlow({
    period,
    shared,
    manual,
    ...bank,
    origins: origins.filter((origin) => !cards.has(origin.name)).map((origin) => origin.name),
  });
}
