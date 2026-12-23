import { describe, expect, it } from "vitest";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import type { SpendingAlert } from "@/lib/spending-views/alerts";
import type { ExploreGroupRow } from "@/lib/spending-views/explore";
import type { CategoryDriver, MonthOverview } from "@/lib/spending-views/month";
import {
  alertViews,
  categoryRows,
  chartSeries,
  dueNotice,
  dueThisMonth,
  exploreUrl,
  isEmptyMonth,
  monthSentence,
  periodFromParams,
  previousLabel,
  shortDay,
  spendingHref,
} from "./view";

const today = { day: 23, month: 12, year: 2026 };
const december = { month: 12, year: 2026 };
const text = ({ lead, rest }: { lead: string; rest: string }) => (lead + rest).replace(/\u00a0/g, " ");

const driver = (categoryName: string, difference: number, categoryId = categoryName): CategoryDriver => ({
  categoryId,
  categoryName,
  categoryColor: "#000",
  current: Math.max(0, difference),
  previous: Math.max(0, -difference),
  difference,
  merchants: [],
  otherMerchants: { count: 0, difference: 0 },
});

function overview(overrides: {
  difference?: number;
  previous?: number;
  previousMonth?: MonthOverview["comparison"]["previousMonth"];
  basis?: "sameDay" | "fullMonth";
  drivers?: CategoryDriver[];
} = {}): MonthOverview {
  const { difference = -100, previous = 1000, basis = "sameDay", drivers = [] } = overrides;
  return {
    period: { ...december, status: basis === "sameDay" ? "current" : "closed" },
    totals: { expense: 900, expenseToDate: 900, expenseScheduled: 0, income: 2000, balance: 1100 },
    comparison: {
      basis,
      throughDay: 23,
      previousThroughDay: 23,
      expense: { current: previous + difference, previous, difference, change: null },
      previousMonth: overrides.previousMonth ?? { month: 11, year: 2026, expense: 1500 },
    },
    daily: [
      { day: 1, current: 10, previous: 20 },
      { day: 2, current: 30, previous: 40 },
      { day: 3, current: null, previous: 50 },
    ],
    drivers,
    alerts: [],
    refunds: { total: 0, count: 0 },
    billEvidence: null,
  };
}

describe("período no endereço", () => {
  const read = (query: string) => periodFromParams(new URLSearchParams(query), today);

  it("lê mês e ano", () => expect(read("month=3&year=2025")).toEqual({ month: 3, year: 2025 }));

  it.each(["", "month=3", "month=13&year=2026", "month=abc&year=2026", "month=1.5&year=2026", "month=1&year=2027"])(
    "volta ao mês atual com %j",
    (query) => expect(read(query)).toEqual(december)
  );

  it("para a lista em hoje só no mês atual", () => {
    expect(exploreUrl("category", december, today)).toContain("startDate=2026-12-01&endDate=2026-12-23");
    expect(exploreUrl("merchant", { month: 11, year: 2026 }, today)).toContain("month=11&year=2026&level=merchant");
  });

  it("codifica o estabelecimento no link", () => {
    expect(spendingHref(december, { merchant: "Pão & Cia" })).toBe("/gastos?month=12&year=2026&merchant=P%C3%A3o+%26+Cia");
  });
});

describe("frase do mês", () => {
  it("cita as duas que mais pesaram na mesma direção da diferença", () => {
    const drivers = [driver("Moradia", 300), driver("Compras", -250), driver("PIX", -120), driver("Lazer", -30)];
    expect(text(monthSentence(overview({ difference: -100, drivers })))).toBe(
      "R$ 100,00 a menos que em novembro até o dia 23. As maiores quedas foram em compras e PIX."
    );
  });

  it("usa o mês inteiro e o ano quando o mês está fechado", () => {
    const data = overview({
      difference: 50,
      basis: "fullMonth",
      previousMonth: { month: 12, year: 2025, expense: 1000 },
      drivers: [driver("Sem categoria", 50, "uncategorized")],
    });
    expect(text(monthSentence(data))).toBe(
      "R$ 50,00 a mais que em dezembro de 2025. A maior alta foi em gastos sem categoria."
    );
    expect(previousLabel(data)).toBe("dezembro inteiro");
  });

  it("trata diferença zero", () => {
    expect(text(monthSentence(overview({ difference: 0 })))).toBe("O mesmo valor que em novembro até o dia 23.");
  });

  it("sem período anterior, informa só a maior categoria", () => {
    const data = overview({
      previous: 0,
      difference: 80,
      previousMonth: { month: 11, year: 2026, expense: 0 },
      drivers: [driver("Mercado", 80)],
    });
    expect(text(monthSentence(data))).toBe(
      "R$ 80,00 em mercado, a maior categoria. Não há gastos em novembro para comparar."
    );
    expect(previousLabel(data)).toBeUndefined();
    expect(chartSeries(data).previous).toBeUndefined();
  });
});

it("completa a linha anterior quando a resposta daquele mês chega", () => {
  const previous = { ...overview(), daily: [5, 6, 7, 8].map((current, i) => ({ day: i + 1, current, previous: null })) };
  expect(chartSeries(overview())).toEqual({ current: [10, 30], previous: [20, 40, 50] });
  expect(chartSeries(overview(), previous).previous).toEqual([5, 6, 7, 8]);
});

it("mês com só estorno não é vazio", () => {
  const empty = overview({ previous: 1000, difference: -1000 });
  empty.totals = { expense: 0, expenseToDate: 0, expenseScheduled: 0, income: null, balance: null };
  expect(isEmptyMonth(empty)).toBe(true);
  expect(isEmptyMonth({ ...empty, refunds: { total: 10, count: 1 } })).toBe(false);
});

it("deixa sem categoria por último e tira linhas sem gasto nos dois períodos", () => {
  const row = (key: string, current: number, previous: number) =>
    ({ key, name: key, comparison: { current, previous, difference: 0, change: null } }) as ExploreGroupRow;
  const rows = [row("uncategorized", 90, 0), row("a", 50, 0), row("b", 0, 0), row("c", 0, 30)];
  expect(categoryRows(rows).map(({ key }) => key)).toEqual(["a", "c", "uncategorized"]);
});

describe("ainda vence", () => {
  const recurring = (id: string, nextChargeDate: string, kind: "fixed" | "subscription") => ({
    id,
    description: id,
    nextChargeDate,
    monthlyAmount: 40,
    classification: { kind },
  });
  const commitments = {
    currentMonth: "2026-12",
    months: [{ month: "2026-12", total: 300.3, charged: 100.1 }],
    installments: [
      {
        id: "p1",
        description: "Notebook",
        totalInstallments: 10,
        parcels: [
          { number: 3, date: "2026-12-10", amount: 50, status: "charged" },
          { number: 4, date: "2026-12-28", amount: 50, status: "projected" },
          { number: 5, date: "2027-01-28", amount: 50, status: "projected" },
        ],
      },
    ],
    subscriptions: [recurring("Música", "2026-12-30", "subscription"), recurring("Já cobrada", "2027-01-05", "subscription")],
    fixed: [recurring("Internet", "2026-12-20", "fixed")],
    unlinkedCharges: [
      { transactionId: "u1", description: "Avulsa", kind: "fixed", date: "2026-12-29", amount: 30 },
      { transactionId: "u2", description: "Já paga", kind: "fixed", date: "2026-12-23", amount: 30 },
    ],
    // Fatura cujas compras já contam: não pode aparecer.
    excluded: [{ type: "recurring", id: "fatura", description: "Fatura do cartão", monthlyAmount: 900 }],
  } as unknown as CommitmentsResponse;

  it("lista por data só o que falta no mês, sem a fatura já contada", () => {
    const { items, total } = dueThisMonth(commitments, today);
    expect(items.map(({ title, kind }) => [title, kind])).toEqual([
      ["Internet", "Fixa"],
      ["Notebook", "Parcela 4 de 10"],
      ["Avulsa", "Fixa"],
      ["Música", "Assinatura"],
    ]);
    expect(total).toBe(200.2);
  });

  it("separa a revisão e usa o valor de cada lançamento futuro confirmado", () => {
    const data: CommitmentsResponse = {
      ...commitments,
      forecast: {
        asOf: "2026-12-23", minimum: 140.03, maximum: 180.03, cashBills: [],
        reviews: [{
          recurringId: commitments.fixed[0].id, recordedDate: "2026-12-05", recordedAmount: 40,
          amount: 40, reason: "Mesma descrição e valor.", method: "boleto",
        }],
      },
      subscriptions: [{
        ...commitments.subscriptions[0],
        charges: [{ date: "2026-12-27", amount: 30.02 }, { date: "2026-12-30", amount: 30.01 }],
      }],
    };
    const due = dueThisMonth(data, today);
    expect(due.total).toBe(140.03);
    expect(due.items.map(({ amount, status }) => [amount, status])).toEqual([
      [30.02, "confirmed"], [50, "projected"], [30, "confirmed"], [30.01, "confirmed"],
    ]);
    expect(dueThisMonth(commitments, today).items[0].status).toBe("missing");
  });

  it("avisa o prazo só até dois dias", () => {
    expect(["2026-12-20", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"].map((date) => dueNotice(date, today))).toEqual([
      "sem lançamento", "vence hoje", "vence amanhã", "vence em 2 dias", null,
    ]);
    expect(shortDay("2026-12-05")).toBe("05 dez");
  });
});

it("descreve os alertas na ordem recebida, sem repetir os sem categoria", () => {
  const base = { categoryId: "c1", categoryName: "Lazer", categoryColor: "#000" };
  const transaction = { id: "t", description: "x", amount: 90, date: "2026-12-05", origin: "Conta" };
  const alerts: SpendingAlert[] = [
    { ...base, type: "overBudget", id: "o", impact: 60, budgetAmount: 100, spent: 160, unusualTransactions: [transaction] },
    { ...base, type: "uncategorized", id: "u", impact: 50, count: 2 },
    { ...base, type: "duplicate", id: "d", impact: 40, amount: 40, count: 2, merchant: "Cinema", transactions: [{ ...transaction, date: "2026-12-12" }, transaction] },
    { ...base, type: "unusual", id: "n", impact: 30, categoryAverage: 60, merchant: "Show", transaction },
  ];
  const views = alertViews(alerts, december);
  expect(views.map(({ title }) => title)).toEqual(["Lazer", "Cinema", "Show"]);
  expect(views[0].description).toContain("com 1 compra incomum");
  expect(views[0].href).toBe("/gastos?month=12&year=2026&categoryId=c1");
  expect(views[1].description).toContain("dias 5 e 12");
  expect(views[2].href).toContain("merchant=Show");
});
