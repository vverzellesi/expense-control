import type { Origin, Prisma } from "@prisma/client";
import type { SpendingContext } from "@/lib/spending-data";
import { parseHistory, ruleFor, type CardRule, type CycleHistory } from "@/lib/card-cycle";
import prisma from "@/lib/db";

type Owner = { userId: string; spaceId: string | null };
type Tx = Prisma.TransactionClient;

export const cyclePrefix = "card-cycle:";

export function cycleScope(spaceId: string | null) {
  return spaceId ? `${cyclePrefix}space:${spaceId}:` : `${cyclePrefix}personal:`;
}

export function personalCycleKey(id: string): string {
  return cycleScope(null) + id;
}

// Settings pertence a um usuário. No espaço, todos usam o mesmo titular estável.
async function cycleOwner(db: Tx, ctx: Owner) {
  if (!ctx.spaceId) return ctx.userId;
  const space = await db.space.findUniqueOrThrow({
    where: { id: ctx.spaceId }, select: { createdBy: true },
  });
  return space.createdBy;
}

async function loadHistories(db: Tx, userId: string, prefix: string, ids: string[]) {
  const rows = await db.settings.findMany({
    where: { userId, key: { in: ids.map(id => prefix + id) } },
    select: { key: true, value: true },
  });
  return new Map(rows.map(row => [row.key.slice(prefix.length), parseHistory(row.value)]));
}

export async function withCycles<T extends { id: string }>(
  ctx: Owner | SpendingContext, cards: readonly T[], db: Tx = prisma,
): Promise<Array<T & { cycleHistory?: CycleHistory }>> {
  if (!cards.length) return [];
  const spaceId = ctx.spaceId ?? ("ownerFilter" in ctx && "spaceId" in ctx.ownerFilter ? ctx.ownerFilter.spaceId : null);
  const userId = await cycleOwner(db, { userId: ctx.userId, spaceId });
  const histories = await loadHistories(db, userId, cycleScope(spaceId), cards.map(c => c.id));
  return cards.map(card => {
    const cycleHistory = histories.get(card.id);
    return cycleHistory ? { ...card, cycleHistory } : card;
  });
}

export async function clearCycle(tx: Tx, ctx: Owner, id: string) {
  await tx.settings.deleteMany({
    where: { userId: await cycleOwner(tx, ctx), key: cycleScope(ctx.spaceId) + id },
  });
}

export class InvalidCycle extends Error {}

export async function updateCycle(
  tx: Tx, ctx: Owner, card: CardRule & { id: string },
  edit: Partial<CardRule> & { cycleFrom?: unknown; correctCycle?: unknown },
) {
  const { cycleFrom, correctCycle } = edit;
  const base = { billingCycleDay: card.billingCycleDay, dueDateDay: card.dueDateDay };
  const days = (prior: CardRule): CardRule => ({
    billingCycleDay: edit.billingCycleDay === undefined ? prior.billingCycleDay : edit.billingCycleDay,
    dueDateDay: edit.dueDateDay === undefined ? prior.dueDateDay : edit.dueDateDay,
  });
  if (correctCycle !== undefined && typeof correctCycle !== "boolean") throw new InvalidCycle();
  if (correctCycle) {
    if (cycleFrom !== undefined) throw new InvalidCycle();
    await clearCycle(tx, ctx, card.id);
    return { rule: days(base) };
  }
  if (cycleFrom === undefined) {
    const proposed = days(base);
    if (proposed.billingCycleDay !== base.billingCycleDay || proposed.dueDateDay !== base.dueDateDay) {
      throw new InvalidCycle();
    }
    const [unchanged] = await withCycles(ctx, [card], tx);
    return { cycleHistory: unchanged.cycleHistory };
  }
  if (typeof cycleFrom !== "string") throw new InvalidCycle();

  const userId = await cycleOwner(tx, ctx);
  const prefix = cycleScope(ctx.spaceId);
  const key = prefix + card.id;
  const existing = (await loadHistories(tx, userId, prefix, [card.id])).get(card.id);
  const rule = days(ruleFor({ ...base, cycleHistory: existing }, cycleFrom));
  const changes = (existing?.changes ?? []).filter(change => change.from !== cycleFrom);
  changes.push({ from: cycleFrom, ...rule });
  changes.sort((a, b) => a.from.localeCompare(b.from));
  const value = JSON.stringify({ base: existing?.base ?? base, changes });
  let cycleHistory: CycleHistory;
  try {
    cycleHistory = parseHistory(value);
  } catch {
    throw new InvalidCycle("Verifique os dias e se o fechamento ocorre após o corte anterior.");
  }
  await tx.settings.upsert({
    where: { key_userId: { key, userId } },
    create: { key, userId, value }, update: { value },
  });
  const { billingCycleDay, dueDateDay } = cycleHistory.changes[cycleHistory.changes.length - 1];
  return { rule: { billingCycleDay, dueDateDay }, cycleHistory };
}

export async function copyOrigins(tx: Tx, userId: string, spaceId: string, origins: Origin[]) {
  if (!origins.length) return;
  const cards = await withCycles({ userId, spaceId: null }, origins, tx);
  const copies = await tx.origin.createManyAndReturn({
    data: cards.map(o => ({
      name: o.name, type: o.type, creditLimit: o.creditLimit, rotativoRateMonth: o.rotativoRateMonth,
      parcelamentoRate: o.parcelamentoRate, cetAnual: o.cetAnual,
      billingCycleDay: o.billingCycleDay, dueDateDay: o.dueDateDay, spaceId,
    })),
    select: { id: true, name: true },
  });
  // A ordem de retorno do lote não é garantida. O nome é único dentro do espaço.
  const ids = new Map(copies.map(copy => [copy.name, copy.id]));
  const histories = cards.filter(card => card.cycleHistory);
  if (!histories.length) return;
  const owner = await cycleOwner(tx, { userId, spaceId });
  await tx.settings.createMany({
    data: histories.map(card => ({
      userId: owner, key: cycleScope(spaceId) + ids.get(card.name)!, value: JSON.stringify(card.cycleHistory),
    })),
  });
}
