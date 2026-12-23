import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth-utils";
import { SpacePermissions } from "@/lib/space-context";
import { loadForecast } from "./forecast";
import type { CardStatement, StatementItem } from "./types";

const { recurring, transactions } = vi.hoisted(() => ({ recurring: vi.fn(), transactions: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: {
  recurringExpense: { findMany: recurring }, transaction: { findMany: transactions },
} }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

const personal: AuthContext = { userId: "u", spaceId: null, ownerFilter: { userId: "u" }, permissions: null };
const space = (role: "LIMITED" | "MEMBER"): AuthContext => ({
  userId: "u", spaceId: "s", ownerFilter: { spaceId: "s" }, permissions: new SpacePermissions(role),
});
const card = { id: "card-id", name: "Horizonte", billingCycleDay: 15, dueDateDay: 22 };
const purchase: StatementItem = {
  id: "tx-id", date: "2027-01-01", kind: "purchase", description: "Livro", segment: "current", cents: 203,
};
const parcel: StatementItem = {
  ...purchase, kind: "installment", description: "Mesa", installmentId: "group-id",
  installment: { current: 2, total: 4 }, segment: "inheritedInstallments", cents: 400,
};
const rule = { id: "rule-id", description: "Música", defaultAmount: 3.01, dayOfMonth: 1 };
const open: CardStatement = {
  source: "estimate", status: "open", startDate: "2026-12-16", closingDate: "2027-01-15", dueDate: "2027-01-22",
  updatedAt: null, totalCents: 900, balanceCents: null, paidDate: null, paidCents: null, differenceCents: null,
  items: [purchase, parcel, { ...purchase, segment: "fixed", recurringId: rule.id, cents: 297 }], excluded: [],
};
const closed = (dueDate: string): CardStatement => ({
  ...open, dueDate, source: "bank", status: "closed", totalCents: 203, items: [purchase], differenceCents: 0,
});
const load = (statement: CardStatement | null, history: CardStatement[] = [], ctx = personal, origin: Parameters<typeof loadForecast>[1] = card) =>
  loadForecast(ctx, origin, "2027-01", "2027-01-02", statement, history, [card.name]);

beforeEach(() => {
  recurring.mockReset().mockResolvedValue([]);
  transactions.mockReset().mockResolvedValue([]);
});

describe("previsão do cartão", () => {
  it("usa a fatura pronta, desconta recorrentes e substitui a projeção pela parcela gravada", async () => {
    recurring.mockResolvedValue([rule, { ...rule, id: "bill", description: "Fatura Horizonte" }]);
    transactions.mockResolvedValue([
      { date: new Date("2027-01-16T03:00:00Z"), description: "Mesa", amount: -4.01,
        installmentId: parcel.installmentId, currentInstallment: 3, installment: { totalInstallments: 4 } },
      { date: new Date("2027-02-01T12:00:00Z"), description: "Música", amount: 3, recurringExpenseId: rule.id },
    ]);
    const bills = await load(open);
    expect(bills.map(b => b.committedCents)).toEqual([900, 701, 702]);
    expect(bills[0].layers).toMatchObject([{ label: "Já registrado", cents: open.totalCents }]);
    for (const bill of bills) {
      expect(bill.committedCents).toBe(bill.layers.reduce((sum, layer) => sum + layer.cents, 0));
      expect(JSON.stringify(bill)).not.toContain("-id");
    }
    expect(recurring).toHaveBeenCalledTimes(1);
    expect(transactions).toHaveBeenCalledTimes(1);
    for (const query of [recurring, transactions]) {
      expect(query.mock.calls[0][0].where).toMatchObject({ userId: "u", spaceId: null, origin: card.name, type: "EXPENSE" });
    }
  });

  it("usa o vencimento observado sem corte e só projeta parcelas vinculadas e regras mensais", async () => {
    recurring.mockResolvedValue([rule]);
    const bills = await load({ ...open, startDate: null, closingDate: null, dueDate: "2027-01-18" });
    expect(bills.map(b => b.due)).toEqual(["2027-01-18", "2027-02-18", "2027-03-18"]);
    expect(bills.every(b => b.byDueDate && !b.start && !b.closing)).toBe(true);
    expect(bills.map(b => b.committedCents)).toEqual([900, 701, 701]);
    expect(transactions).not.toHaveBeenCalled();
  });

  it.each([true, false])("mantém a série da aberta ao consultar um mês futuro, corte confirmado %s", async confirmed => {
    const active = confirmed ? open : { ...open, startDate: null, closingDate: null, dueDate: "2027-01-18" };
    const [february, march, april] = await loadForecast(
      personal, card, "2027-02", "2027-01-02", active, [], [card.name],
    );
    expect(february).toMatchObject({
      due: confirmed ? "2027-02-22" : "2027-02-18", byDueDate: !confirmed, committedCents: 400,
      layers: [{ label: "Parcelas conhecidas", items: [{ description: "Mesa · 3/4", estimated: true }] }],
    });
    expect(march.layers[0].items[0].description).toBe("Mesa · 4/4");
    expect(april.committedCents).toBeNull();
  });

  it("preserva a divergência da série bancária em um mês futuro sem documento", async () => {
    const history = ["2026-12-18", "2026-10-18", "2026-11-18"].map(closed);
    const bills = await load(null, history);
    expect(bills[1]).toMatchObject({ byDueDate: true, due: "2027-02-18", committedCents: null });
    expect(await load(null, [], personal, { ...card, billingCycleDay: null, dueDateDay: null })).toEqual([]);
  });

  it("só inclui o saldo parcial no vencimento seguinte e quando ainda não lançado", async () => {
    const partial: CardStatement = { ...closed("2026-12-22"), status: "partial", balanceCents: 101 };
    const [first, second] = await load(open, [partial]);
    expect(first).toMatchObject({ committedCents: 1001, missingInterest: true });
    expect(second.missingInterest).toBe(false);
    const [posted] = await load({ ...open, items: [{ ...purchase, kind: "previous" }] }, [partial]);
    expect(posted.committedCents).toBe(900);
  });

  it("usa três faturas completas para compras avulsas e mantém a estimativa fora das camadas", async () => {
    const history = ["2026-10-22", "2026-11-22", "2026-12-22"].map(closed);
    const [first] = await load(open, history);
    expect(first.estimate).toEqual({ average: 203, recorded: 203, remaining: 0 });
    expect(first.committedCents).toBe(900);
    history[0].differenceCents = 10;
    expect((await load(open, history))[0].estimate).toBeNull();
  });

  it("projeta uma única vez a parcela avulsa vista em duas faturas e encerra a série", async () => {
    const item = { ...parcel, installmentId: undefined, installment: { current: 2, total: 3 } };
    const previous = { ...closed("2026-12-22"), items: [{ ...item, installment: { current: 1, total: 3 } }] };
    const bills = await load({ ...open, items: [item] }, [previous]);
    expect(bills.map(b => b.committedCents)).toEqual([900, 400, null]);
  });

  it("preenche a lacuna anterior à última parcela gravada, sem repetir a gravada", async () => {
    transactions.mockResolvedValue([{
      date: new Date("2027-03-01T12:00:00Z"), description: "Mesa", amount: 3.99,
      installmentId: parcel.installmentId, currentInstallment: 4, installment: { totalInstallments: 4 },
    }]);
    const bills = await load(open);
    expect(bills.map(b => b.committedCents)).toEqual([900, 400, 399]);
  });

  it("não lê nada sem permissão para lançamentos", async () => {
    const ctx = space("MEMBER");
    vi.spyOn(ctx.permissions!, "canViewTransactions").mockReturnValue(false);
    await expect(load(open, [], ctx)).rejects.toThrow("Forbidden");
    expect(transactions).not.toHaveBeenCalled();
    expect(recurring).not.toHaveBeenCalled();
  });

  it.each(["MEMBER", "LIMITED"] as const)("aplica visibilidade e privacidade no espaço para %s", async role => {
    const bills = await load(open, [closed("2026-12-22")], space(role));
    const visible = role === "LIMITED" ? { createdByUserId: "u" }
      : { OR: [{ isPrivate: false }, { createdByUserId: null }, { createdByUserId: "u" }] };
    const local = { ...visible, spaceId: "s", deletedAt: null, investmentTransaction: null, pluggyLinks: { none: {} } };
    expect(transactions.mock.calls[0][0].where).toMatchObject(local);
    expect(recurring.mock.calls[0][0].where).toMatchObject({
      spaceId: "s", ...(role === "LIMITED" && { userId: "u" }),
      AND: [{ OR: [{ transactions: { none: {} } }, { transactions: { some: local } }] }],
    });
    expect(bills[1].committedCents).toBeNull();
    expect(await load({ ...open, source: "bank" }, [], space(role))).toEqual([]);
  });
});

describe("sequência observada", () => {
  const changed = { ...card, billingCycleDay: 7, dueDateDay: 11, cycleHistory: {
    base: { billingCycleDay: 16, dueDateDay: 23 },
    changes: [{ from: "2027-01", billingCycleDay: 7, dueDateDay: 11 }],
  } };
  const previous = { ...closed("2026-12-23"), items: [parcel] };

  it("não antecipa a quarta parcela quando o agendamento cai no ciclo da terceira", async () => {
    transactions.mockResolvedValue([{ date: new Date("2027-01-03T12:00:00Z"), description: "Mesa", amount: 4,
      installmentId: parcel.installmentId, currentInstallment: 4, totalInstallments: 4 }]);
    const bills = await load(null, [previous], personal, changed);
    expect(bills.map(b => b.committedCents)).toEqual([400, 400, null]);
    expect(bills[0].layers[0].items[0].description).toBe("Mesa · 3/4");
    expect(bills[1].layers[0].items[0].description).toBe("Mesa · 4/4");
  });

  it("mantém o valor observado mesmo após uma parcela agendada mais cara", async () => {
    transactions.mockResolvedValue([{ date: new Date("2027-01-03T12:00:00Z"), description: "Mesa", amount: 7,
      installmentId: parcel.installmentId, currentInstallment: 3, totalInstallments: 4 }]);
    const bills = await load(null, [previous], personal, changed);
    expect(bills.map(b => b.committedCents)).toEqual([400, 400, null]);
    expect(bills[0].layers[0].items[0].estimated).toBe(true);
  });

  it("retoma o corte cadastrado quando a vigência muda dentro da previsão", async () => {
    const origin = { ...changed, cycleHistory: { ...changed.cycleHistory,
      changes: [{ from: "2027-02", billingCycleDay: 7, dueDateDay: 11 }] } };
    const bills = await load({ ...open, startDate: null, closingDate: null, dueDate: "2027-01-18" }, [], personal, origin);
    expect(bills[0]).toMatchObject({ due: "2027-01-18", byDueDate: true });
    expect(bills[1]).toMatchObject({ start: "2027-01-17", closing: "2027-02-07", due: "2027-02-11" });
  });

  it("leva o saldo parcial ao ciclo curto sem estender o vencimento antigo", async () => {
    const bills = await load(null, [closed("2026-10-23"), closed("2026-11-23"),
      { ...closed("2026-12-23"), status: "partial", balanceCents: 101 }], personal, changed);
    expect(bills[0]).toMatchObject({ start: "2026-12-17", closing: "2027-01-07", due: "2027-01-11",
      committedCents: 101, missingInterest: true });
    expect(bills[1].missingInterest).toBe(false);
  });
});
