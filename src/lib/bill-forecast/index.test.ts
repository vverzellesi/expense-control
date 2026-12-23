import { describe, expect, it } from "vitest";
import { forecastBills, type BillForecastInput } from ".";

const january = { start: "2026-12-16", closing: "2027-01-15", due: "2027-01-22", entries: [] };
const february = { start: "2027-01-16", closing: "2027-02-28", due: "2027-03-06", entries: [] };
const card = { cardId: "a", cardName: "Horizonte", cycles: [january, february] };
const rule = { id: "music", description: "Música", cents: 2001, dayOfMonth: 31, isActive: true };
const purchase = {
  id: "chair",
  description: "Cadeira",
  totalInstallments: 3,
  installmentAmount: 10.21,
  parcels: [{ date: new Date(2026, 11, 20, 12), amount: -10.22, currentInstallment: 1 }],
};

describe("forecastBills", () => {
  it("respeita o fechamento de cada cartão, inclusive o próprio dia de corte", () => {
    const purchases = [purchase];
    const other = { ...card, cardId: "b", cardName: "Sol", cycles: [{ ...january, closing: "2027-01-20" }] };
    const [first, second] = forecastBills({ ...card, purchases });
    expect(first.committedCents).toBeNull();
    expect(second.layers[0].items.map((item) => item.date)).toEqual(["2027-01-20", "2027-02-20"]);
    expect(forecastBills({ ...other, purchases })[0].committedCents).toBe(1021);
  });

  it("mantém a parcela gravada uma vez e completa só a ausente por compra", () => {
    const purchases = [
      {
        ...purchase,
        parcels: [...purchase.parcels, { date: new Date(2027, 0, 21), amount: 10.2, currentInstallment: 2 }],
      },
    ];
    const entries = [
      { date: "2027-01-21", description: "Cadeira", cents: 1020, installment: { number: 2, total: 3 } },
    ];
    const [bill] = forecastBills({ ...card, purchases, cycles: [{ ...february, entries }] });
    expect(bill.committedCents).toBe(2041);
    expect(bill.layers[0].items).toMatchObject([
      { description: "Cadeira · 2/3" },
      { description: "Cadeira · 3/3", estimated: true },
    ]);
  });

  it.each([29, 30, 31])("ajusta o dia %i em fevereiro comum e bissexto", (dayOfMonth) => {
    const leap = { start: "2028-02-01", closing: "2028-02-29", due: "2028-03-07", entries: [] };
    const bills = forecastBills({
      ...card,
      recurring: [{ ...rule, dayOfMonth }],
      cycles: [january, february, leap],
    });
    expect(bills.flatMap((bill) => bill.layers[0].items.map((item) => item.date))).toEqual([
      `2026-12-${dayOfMonth}`,
      `2027-01-${dayOfMonth}`,
      "2027-02-28",
      "2028-02-29",
    ]);
  });

  it("exclui faturas e inativas, desconta só a ocorrência vinculada no ciclo longo", () => {
    const entries = [{ date: "2027-01-30", description: "Música", recurringId: rule.id, cents: 1990 }];
    const recurring = [
      rule,
      { ...rule, id: "off", isActive: false },
      { ...rule, id: "bill", description: "Fatura Horizonte" },
    ];
    const [bill] = forecastBills({ ...card, cycles: [{ ...february, entries }], recurring });
    expect(bill.committedCents).toBe(3991);
    expect(bill.layers[1].items).toMatchObject([{ date: "2027-02-28" }]);
  });

  it.each([
    [{ cents: 1001 }, 1001, true],
    [{ cents: 1001, ratePercent: 10.5 }, 1106, false],
    [{ cents: 1001, ratePercent: 10, interestCents: 93 }, 1094, false],
  ] as const)("atribui saldo e juros apenas ao destino de %o", (carry, total, missing) => {
    const [first, next] = forecastBills({ ...card, cycles: [{ ...january, carry }, february] });
    expect(first.committedCents).toBe(total);
    expect(first.missingInterest).toBe(missing);
    if (!missing) expect(first.layers[0].items[1].estimated).toBe(true);
    expect(next.committedCents).toBeNull();
  });

  it("isola compras novas, desconta as registradas e respeita créditos e centavos", () => {
    const entries = [
      { date: january.start, description: "Livro", cents: 301, newPurchase: true },
      { date: january.closing, description: "Crédito", cents: -50 },
    ];
    const input: BillForecastInput = { ...card, cycles: [{ ...january, entries }] };
    expect(forecastBills({ ...input, historyCents: [500, 501] })[0].estimate).toBeNull();
    const [bill] = forecastBills({ ...input, historyCents: [500, 501, 501, 7000] });
    expect(bill.estimate).toEqual({ average: 501, recorded: 301, remaining: 200 });
    expect(bill.committedCents).toBe(251);
    expect(forecastBills({ ...input, historyCents: [1, 1, 1] })[0].estimate?.remaining).toBe(0);
  });

  it("não inventa fechamento nem transforma ausência de dados em zero", () => {
    expect(forecastBills({ ...card, cycles: null })).toEqual([]);
    expect(forecastBills(card)[0]).toMatchObject({ committedCents: null, estimate: null, layers: [] });
  });
});

it("mantém o total aberto, sem repetir parcelas, vínculos ou diferenças nas camadas", () => {
  const entries = [
    { date: january.start, description: "Livro", cents: 1000, installment: { number: 1, total: 3 } },
    { date: january.start, description: "Música", cents: 2001, recurringId: "interno" },
  ];
  const [bill] = forecastBills({
    ...card,
    cycles: [{ ...january, entries, recordedCents: 3055 }],
    recurring: [{ ...rule, id: "interno" }],
  });
  expect(bill.byDueDate).toBe(false);
  expect(bill.layers).toEqual([
    {
      label: "Já registrado",
      cents: 3055,
      items: [{ description: "Total da fatura aberta", cents: 3055 }],
    },
  ]);
  const [next] = forecastBills({ ...card, cycles: [{ ...january, entries }] });
  expect(JSON.stringify(next.layers)).not.toContain("interno");
});

it("sem corte, prevê uma ocorrência por vencimento sem atribuir data de compra", () => {
  const [bill] = forecastBills({
    ...card,
    cycles: [{ start: null, closing: null, due: january.due, entries: [] }],
    recurring: [rule],
    purchases: [purchase],
  });
  expect(bill).toMatchObject({ byDueDate: true, start: null, closing: null, committedCents: 2001 });
  expect(bill.layers[0].items).toEqual([{ description: "Música", cents: 2001, estimated: true }]);
});
