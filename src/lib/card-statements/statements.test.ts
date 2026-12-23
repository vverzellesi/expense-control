import { describe, expect, it } from "vitest";
import { buildStatement, forecastCycle, projectedDue } from "./statements";
import { matchBills, type BankLine } from "./bank";

const check = {
  dueDate: "2026-12-10", totalCents: 10001, debitsCents: 10001, creditsCents: 0,
  transactions: 1, previousTotalCents: null, result: "not_evaluable", reason: "first_in_series", residueCents: null,
};
const source = (list: unknown[]) => ({ accounts: [{ accountType: "CREDIT", status: "ok", bills: { list, orphanTransactions: 0 } }] });
const line: BankLine = {
  billId: "a", date: "2026-11-30", sourceDate: "2026-11-30", direction: "DEBIT", cents: 10001,
  description: "Mercado", kind: "purchase", id: "t", confirmed: true,
};
const card = { billingCycleDay: 4, dueDateDay: 10 };
const cycle = forecastCycle(card, "2027-01", "2026-12-23")!;

describe("Vínculo bancário da fatura", () => {
  it("expõe divergência do cadastro apenas com série bancária estável e consecutiva", () => {
    const dates = ["2026-08-18", "2026-09-18", "2026-10-18"];
    expect(projectedDue(card, "2026-11", dates)).toBe("2026-11-18");
    expect(projectedDue(card, "2026-11", dates.slice(1))).toBeNull();
    expect(projectedDue(card, "2026-11", [...dates.slice(0, 2), "2026-10-19"])).toBeNull();
    expect(projectedDue(card, "2026-12", dates)).toBeNull();
    expect(projectedDue({ ...card, dueDateDay: 18 }, "2026-11", dates)).toBeNull();
  });

  it("confere também créditos e contagem, mesmo com dois totais iguais", () => {
    const second = { ...check, dueDate: "2027-01-10", debitsCents: 3000, creditsCents: 3000, transactions: 2,
      previousTotalCents: 10001, result: "balanced", residueCents: 0, reason: null };
    const lines: BankLine[] = [line, { ...line, billId: "b", cents: 3000 }, {
      ...line, billId: "b", direction: "CREDIT", cents: 3000, kind: "credit",
    }];
    expect(matchBills(source([second, check]), lines).map(b => b.dueDate)).toEqual(["2026-12-10", "2027-01-10"]);
    for (const change of [{ transactions: 3 }, { creditsCents: 3001 }, { debitsCents: 3001 }]) {
      expect(matchBills(source([{ ...second, ...change }]), lines)).toEqual([]);
    }
  });

  it("recusa empates nos dois sentidos, contas ambíguas, pendências e dados inválidos", () => {
    const one = source([check]);
    for (const data of [source([check, { ...check, dueDate: "2027-01-10" }]), null, {},
      { accounts: [...one.accounts, ...one.accounts] }, source([{ ...check, dueDate: "2026-02-30" }])]) {
      expect(matchBills(data, [line])).toEqual([]);
    }
    expect(matchBills(one, [line, { ...line, billId: "b" }])).toEqual([]);
    expect(matchBills(one, [{ ...line, confirmed: false }])).toEqual([]);
  });

  it("mantém o saldo anterior, o crédito que o liquida e o resíduo com sinal, sem inventar juros", () => {
    const other = { ...check, previousTotalCents: 5000, totalCents: 10008, creditsCents: 5000,
      transactions: 2, residueCents: 7, reason: null, result: "residue_positive" };
    const [bill] = matchBills(source([other]), [line, { ...line, kind: "payment", direction: "CREDIT", cents: 5000 }]);
    expect(bill).toMatchObject({ totalCents: 10008, differenceCents: 7, paidCents: null, balanceCents: null });
    expect(bill.items.map(i => i.cents)).toEqual([5000, 10001, -5000]);
    expect(bill.items.some(i => i.kind === "interest")).toBe(false);
  });

  it.each(["2026-12-09", "2026-12-10"])("aceita o crédito na véspera e usa a data do débito %s", date => {
    const payment: BankLine = { ...line, id: null, billId: null, direction: "CREDIT", kind: "payment",
      sourceDate: "2026-12-09", date: "2026-12-09", confirmed: false, pending: true };
    const debit = { date, cents: line.cents };
    const data = source([check]);
    expect(matchBills(data, [line, payment], [debit])[0])
      .toMatchObject({ paidDate: date, paidCents: line.cents, balanceCents: 0, status: "paid" });
    expect(matchBills(data, [line, payment, payment], [debit])[0].paidDate).toBeNull();
    expect(matchBills(data, [line, payment], [{ ...debit, date: "2026-12-11" }])[0].paidDate).toBeNull();
    expect(matchBills(data, [line, payment], [{ ...debit, cents: 5000 }])[0].paidDate).toBeNull();
    expect(matchBills(data, [line, payment], [debit, { ...debit, date: "2026-12-10" }])[0].paidDate).toBeNull();
    expect(matchBills(data, [line, { ...payment, billId: "órfã" }], [debit])[0].paidDate).toBeNull();
  });

  it("um pagamento parcial só entra na fatura anterior com evidência de liquidação", () => {
    const next = { ...check, dueDate: "2027-01-10", previousTotalCents: 10001, totalCents: 6001,
      debitsCents: 0, creditsCents: 4000, residueCents: 0, reason: null, result: "balanced" };
    const payment: BankLine = { ...line, id: null, billId: "b", direction: "CREDIT", kind: "payment",
      sourceDate: "2026-12-09", date: "2026-12-09", cents: 4000 };
    const data = source([check, next]);
    const debit = { date: check.dueDate, cents: 4000 };
    expect(matchBills(data, [line, payment])[0].paidCents).toBeNull();
    expect(matchBills(data, [line, payment], [debit, debit])[0].paidCents).toBeNull();
    const [first, second] = matchBills(data, [line, payment], [debit]);
    expect(first).toMatchObject({ status: "partial", balanceCents: 6001, paidCents: 4000, paidDate: check.dueDate });
    expect(second).toMatchObject({ status: "closed", totalCents: 6001, paidCents: null });
  });
});

describe("Ciclos de cartão", () => {
  it("prevê apenas o ciclo vigente e respeita a virada, a data de corte e o último dia do mês", () => {
    expect(cycle).toEqual({ startDate: "2026-12-05", closingDate: "2027-01-04", dueDate: "2027-01-10" });
    expect(forecastCycle({ billingCycleDay: 31, dueDateDay: 5 }, "2028-03", "2028-02-29"))
      .toEqual({ startDate: "2028-02-01", closingDate: "2028-02-29", dueDate: "2028-03-05" });
    for (const billingCycleDay of [4, 10, 29, null]) {
      expect(forecastCycle({ billingCycleDay, dueDateDay: 10 }, "2026-08", "2026-12-23")).toBeNull();
    }
  });

  it("inclui pendências após a última compra fechada, mesmo antes do início previsto", () => {
    const pending: BankLine = { ...line, billId: null, date: "2026-12-03", confirmed: false, pending: true };
    const result = buildStatement(cycle, "2026-12-23", [pending, { ...pending, date: "2026-12-01" },
      { ...pending, pending: false }], "2026-12-23", "2026-12-01");
    expect(result?.items).toHaveLength(1);
    expect(result?.items[0]).toMatchObject({ date: "2026-12-03", outsideCycle: true });
    expect(result?.startDate).toBe("2026-12-05");
  });

  it("não mistura faturas, pagamentos ou itens futuros na estimativa", () => {
    const item: BankLine = { ...line, billId: null, date: "2026-12-06", confirmed: false };
    const statement = buildStatement(cycle, "2026-12-23", [item, { ...item, kind: "credit", direction: "CREDIT", cents: 50 },
      { ...item, date: "2026-12-04" }, { ...item, date: "2026-12-24" }, { ...item, billId: "outra" },
      { ...item, kind: "payment", direction: "CREDIT" }]);
    expect(statement).toMatchObject({ totalCents: 9951, status: "open", balanceCents: null, paidCents: null });
    expect(statement?.items).toHaveLength(2);
    expect(buildStatement(cycle, "2026-12-23", [])).toBeNull();
  });
});

it("respeita o corte anterior ao encurtar o ciclo na virada do ano", () => {
  const origin = { billingCycleDay: 7, dueDateDay: 11, cycleHistory: {
    base: { billingCycleDay: 16, dueDateDay: 23 }, changes: [{ billingCycleDay: 7, dueDateDay: 11, from: "2027-01" }],
  } };
  expect(projectedDue(origin, "2027-01", ["2026-10-23", "2026-11-23", "2026-12-23"])).toBeNull();
  for (const day of ["2026-12-07", "2026-12-08", "2026-12-16", "2026-12-17", "2027-01-07", "2027-01-08"]) {
    const matches = ["2026-12", "2027-01", "2027-02"].flatMap(key => forecastCycle(origin, key, day)?.dueDate ?? []);
    expect(matches).toEqual([day <= "2026-12-16" ? "2026-12-23" : day <= "2027-01-07" ? "2027-01-11" : "2027-02-11"]);
  }
});
