import { describe, expect, it } from "vitest";
import { getMonthBoundaries } from "@/lib/date-utils";
import { buildSpendingLedger, totalOf, type SpendingTransaction } from "@/lib/spending";
import { buildDaily, dailyRange, levelOf, scaleOf, type DailyFilters } from "./daily";
import { buildExplore } from "./explore";

const NOW = new Date(2026, 11, 23, 15);
const NONE: DailyFilters = { categoryId: null, merchant: null, origin: null, everyday: false };
let id = 0;

function tx(month: number, day: number, amount: number, changes: Partial<SpendingTransaction> = {}): SpendingTransaction {
  return {
    id: "t" + ++id, description: "Mercado Aurora", amount: -amount, date: new Date(2026, month - 1, day, 12), type: amount < 0 ? "INCOME" : "EXPENSE",
    origin: "Cartão A", categoryId: "mercado", category: { name: "Mercado", color: "#000000" }, ...changes,
  };
}
const lazer = { categoryId: "lazer", category: { name: "Lazer", color: "#000000" }, description: "Cinema Lume", origin: "Conta B" };

const rows = [
  tx(9, 1, 70), tx(10, 5, 70), tx(11, 2, 140), tx(11, 24, 999),
  tx(12, 1, 2000, { description: "Aluguel", isFixed: true, origin: "Conta B" }),
  tx(12, 5, 30), tx(12, 5, 20, lazer), tx(12, 6, 40),
  tx(12, 8, 60, { description: "Loja Sol 3/10", isInstallment: true, currentInstallment: 3, totalInstallments: 10 }),
  tx(12, 10, -15, { description: "Estorno Mercado Aurora" }),
  tx(12, 23, 25), tx(12, 28, 80),
];
const entries = (list = rows) => buildSpendingLedger({ transactions: list }).expenses;
const build = (filters: Partial<DailyFilters> = {}, month = 12, list = rows, dataStart: Date | null = new Date(2026, 8, 1, 12), now = NOW) =>
  buildDaily(entries(list), { period: getMonthBoundaries(2026, month), filters: { ...NONE, ...filters }, dataStart, now });
const on = (result: ReturnType<typeof build>, day: number) => result.days[day - 1];

describe("gasto por dia", () => {
  it("soma por dia, para em hoje e deixa o futuro à parte", () => {
    const result = build();
    expect(result.days).toHaveLength(31);
    expect(on(result, 5)).toMatchObject({ date: "2026-12-05", weekday: 6, total: 50, count: 2, status: "past" });
    expect(on(result, 10)).toMatchObject({ total: -15, count: 0, level: 0 });
    expect(on(result, 23).status).toBe("today");
    expect(on(result, 28)).toMatchObject({ total: 80, status: "future" });
    expect(result).toMatchObject({ total: 2160, scheduled: 80, count: 6 });
    expect(result.stats).toMatchObject({ elapsedDays: 23, daysWithoutSpending: 18, average: 93.91 });
  });

  it.each([{}, { categoryId: "mercado" }, { merchant: "MERCADO AURORA" }])("tem o total de Explorar gastos com %o", (filters) => {
    const period = getMonthBoundaries(2026, 12);
    const chosen = { ...NONE, ...filters };
    const explore = buildExplore(entries(), {
      period, level: "category", seriesMonths: 0, now: NOW, dataStart: new Date(2026, 8, 1), filters: { categoryId: chosen.categoryId, merchant: chosen.merchant, origins: [] },
    });
    const daily = build(filters);
    expect(daily.total).toBe(explore.total);
    expect(daily.count).toBe(explore.count);
    expect(daily.comparison).toMatchObject(explore.comparison);
    expect(daily.scheduled).toBe(explore.scheduled);
  });

  it("compara com o mês anterior até o mesmo dia", () => {
    // O dia 24 de novembro fica fora.
    expect(build().comparison).toMatchObject({ previous: 140, previousEndDate: "2026-11-23" });
    expect(build({}, 9).comparison).toBeNull();
  });

  it("só o dia a dia tira fixos, parcelas antigas e mantém o resto", () => {
    const result = build({ everyday: true });
    expect(result.total).toBe(100);
    expect(on(result, 1).total).toBe(0);
    expect(on(result, 8).total).toBe(0);
  });

  it("cada filtro oferece o que ainda traz resultado com os outros", () => {
    const { options } = build({ origin: "Conta B" });
    expect(options.origins.map(({ key }) => key)).toEqual(["Conta B", "Cartão A"]);
    expect(options.categories.map(({ label, total }) => [label, total])).toEqual([["Mercado", 2000], ["Lazer", 20]]);
    expect(build({ origin: "Conta B", categoryId: "lazer" }).total).toBe(20);
  });

  it("não conta como sem gasto o que vem antes do primeiro lançamento", () => {
    const list = [tx(12, 20, 40)];
    const result = build({}, 12, list, list[0].date);
    expect(on(result, 19).status).toBe("outside");
    expect(result.stats).toMatchObject({ elapsedDays: 4, average: 10, daysWithoutSpending: 3 });
  });

  it("sem lançamentos e em mês futuro não divide por zero", () => {
    const empty = build({}, 12, [], null);
    expect(empty).toMatchObject({ total: 0, scale: [], comparison: null });
    expect(empty.stats).toMatchObject({ average: null, typical: null, top: [] });
    const future = buildDaily(entries([tx(12, 28, 80)]), {
      period: getMonthBoundaries(2026, 12), filters: NONE, dataStart: new Date(2026, 5, 1), now: new Date(2026, 10, 10, 12),
    });
    expect(future).toMatchObject({ total: 0, scheduled: 80, count: 0 });
    expect(on(future, 28)).toMatchObject({ total: 80, status: "future" });
    expect(future.purchases).toHaveLength(1);
  });

  it("no recorte longo cobre todos os dias, inclusive o bissexto, sem lista de compras", () => {
    const result = buildDaily([], {
      period: [new Date(2024, 0, 1), new Date(2024, 11, 31, 23, 59, 59, 999)], filters: NONE, dataStart: new Date(2023, 0, 1), now: NOW,
    });
    expect(result.days).toHaveLength(366);
    expect(new Set(result.days.map(({ date }) => date)).size).toBe(366);
    expect(result.purchases).toEqual([]);
  });

  it("o mês carrega também os três anteriores", () => {
    const [start, end] = dailyRange(getMonthBoundaries(2026, 2));
    expect([start.getFullYear(), start.getMonth(), end.getMonth()]).toEqual([2025, 10, 1]);
  });
});

describe("tendências", () => {
  it("divide pelas vezes em que o dia da semana ocorreu e traz o costume", () => {
    const { weekdays } = build();
    // Sábados de dezembro até o dia 23: 5, 12 e 19.
    expect(weekdays[6]).toMatchObject({ days: 3, total: 50, average: 16.67, peak: { date: "2026-12-05", total: 50 } });
    expect(weekdays[6].habit).toBe(0);
    // Segundas de setembro a novembro: 70 e 140 em 13 ocorrências.
    expect(weekdays[1].habit).toBe(16.15);
    expect(weekdays.reduce((sum, { total }) => sum + total, 0)).toBe(2160);
  });

  it("sem quatro semanas de histórico não há costume", () => {
    expect(build({}, 12, rows, new Date(2026, 10, 10)).weekdays[1].habit).toBeNull();
  });

  it("fim de semana e dias úteis", () => {
    expect(build().weekend).toEqual({ average: 15, weekdayAverage: 121.76, share: 4 });
  });

  it("dia típico é a mediana, sem o peso do aluguel", () => {
    expect(build().stats.typical).toBe(50);
    expect(build().stats.top[0]).toEqual({ date: "2026-12-01", total: 2000 });
  });
});

describe("escala de cor", () => {
  it("um valor muito alto não apaga a diferença entre os outros dias", () => {
    const scale = scaleOf([10, 20, 30, 40, 5000, 0, -5]);
    expect(scale).toEqual([20, 30, 40]);
    expect([0, -5, 10, 30, 40, 5000].map((value) => levelOf(value, scale))).toEqual([0, 0, 1, 2, 3, 4]);
  });

  it("dias iguais ficam no nível mais claro", () => {
    const scale = scaleOf([50, 50, 50]);
    expect(levelOf(50, scale)).toBe(1);
  });

  it("a soma dos dias fecha com o razão", () => {
    const all = build().days.reduce((sum, { total }) => sum + total, 0);
    expect(all).toBe(totalOf(entries(rows.filter(({ date }) => date.getMonth() === 11))));
  });
});
