import { z } from "zod";

const day = z.number().int().min(1).max(31).nullable();
const rule = z.object({ billingCycleDay: day, dueDateDay: day }).strict();
const history = z.object({
  base: rule,
  changes: z.array(rule.extend({ from: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/) })).min(1),
}).strict().refine(({ changes }) => changes.every(({ from }, i) => !i || from > changes[i - 1].from));

export type CardRule = z.infer<typeof rule>;
export type CycleHistory = z.infer<typeof history>;
export type CycleCard = CardRule & { cycleHistory?: CycleHistory };

export function parseHistory(value: string): CycleHistory {
  const parsed = history.parse(JSON.parse(value));
  const card = { ...parsed.base, cycleHistory: parsed };
  for (const { from } of parsed.changes) {
    const dates = boundaries(card, from);
    if (dates && dates.startDate > dates.closingDate) {
      throw new Error("O fechamento precisa ser posterior ao corte anterior.");
    }
  }
  return parsed;
}

export function hasEffectiveChange(card: { cycleHistory?: CycleHistory }, month: string) {
  return !!card.cycleHistory && card.cycleHistory.changes[0].from <= month;
}

export function ruleFor(card: CycleCard, month: string): CardRule {
  const rules = card.cycleHistory;
  if (!rules) return card;
  let current = rules.base;
  for (const change of rules.changes) {
    if (change.from > month) break;
    current = change;
  }
  return current;
}

export const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

export function cycleDay(month: string, offset: number, day: number) {
  const [year, number] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, number + offset, 0)).getUTCDate();
  return new Date(Date.UTC(year, number - 1 + offset, Math.min(last, day))).toISOString().slice(0, 10);
}

export function closingBefore(dueDate: string, close: number) {
  const month = dueDate.slice(0, 7);
  const date = cycleDay(month, 0, close);
  return date < dueDate ? date : cycleDay(month, -1, close);
}

// O livro legado identifica a fatura pelo mês do corte. Preserva essa convenção
// até a primeira vigência explícita, inclusive no limite inicial da troca.
function closing(card: CycleCard, month: string, fallback?: number) {
  const { billingCycleDay, dueDateDay } = ruleFor(card, month);
  const close = billingCycleDay ?? fallback;
  if (!close) return null;
  const legacy = fallback && !hasEffectiveChange(card, month);
  if (legacy || !dueDateDay || close <= dueDateDay) return cycleDay(month, 0, close);
  const date = cycleDay(month, -1, close);
  if (fallback && card.cycleHistory?.changes[0].from === month) {
    // O último mês legado já contabilizou até o seu corte. Se a troca
    // antecipar o corte para antes dele, não reabrir compras já contadas.
    const accounted = cycleDay(month, -1, card.cycleHistory.base.billingCycleDay ?? fallback);
    if (accounted > date) return accounted;
  }
  return date;
}

function boundaries(card: CycleCard, month: string, fallback?: number) {
  const previousMonth = cycleDay(month, -1, 1).slice(0, 7);
  const previous = closing(card, previousMonth, fallback);
  const closingDate = closing(card, month, fallback);
  if (!previous || !closingDate) return null;
  const startDate = new Date(Date.parse(previous) + 86400000).toISOString().slice(0, 10);
  return { startDate, closingDate };
}

export function projectedCycle(card: CycleCard, month: string) {
  const { billingCycleDay: close, dueDateDay: due } = ruleFor(card, month);
  if (!close || !due || close === due || close < 1 || due < 1 || close > 31 || due > 31) return null;
  const dates = boundaries(card, month);
  const dueDate = cycleDay(month, 0, due);
  if (!dates || dates.closingDate >= dueDate || dates.startDate > dates.closingDate) return null;
  return { ...dates, dueDate };
}

export function getBillCycle(year: number, month: number, fallback: number, card?: CycleCard): [Date, Date] {
  const key = cycleDay(monthKey(year, 1), month - 1, 1).slice(0, 7);
  const dates = boundaries(card ?? { billingCycleDay: null, dueDateDay: null }, key, fallback)!;
  return [new Date(dates.startDate + "T00:00:00"), new Date(dates.closingDate + "T23:59:59.999")];
}
