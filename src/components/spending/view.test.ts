import { describe, expect, it } from "vitest";
import { parseView, seriesEnd, transactionsHref, viewHref } from "./view";

const today = { month: 12, year: 2026 };
const parse = (query: string) => parseView(new URLSearchParams(query), today);

describe("endereço de Explorar gastos", () => {
  it("lê os parâmetros usados pelos links de outras telas", () => {
    expect(parse("month=3&year=2026&categoryId=cat-1&merchant=Mercado%20Aurora")).toEqual({
      period: { month: 3, year: 2026 },
      categoryId: "cat-1",
      merchant: "Mercado Aurora",
      groupBy: "category",
      transactionId: null,
    });
  });

  it.each(["", "month=13&year=2026", "month=0&year=2026", "month=5", "month=abc&year=2026", "month=5&year=26"])(
    "usa o mês atual quando o período não serve: %s",
    (query) => expect(parse(query).period).toEqual(today)
  );

  it("ida e volta preservam nomes com acento e símbolos", () => {
    const view = { ...parse("month=1&year=2026"), categoryId: "a&b", merchant: "Pão & Café + 50%", groupBy: "merchant" as const, transactionId: "t1" };
    expect(parse(viewHref(view).split("?")[1])).toEqual(view);
  });

  it.each(["category", "merchant", "origin"] as const)("preserva o agrupamento %s", (groupBy) => {
    const view = { ...parse("month=1&year=2026"), groupBy };
    expect(parse(viewHref(view).split("?")[1])).toEqual(view);
  });

  it("monta o link de Transações com a conta e o mês", () => {
    expect(transactionsHref({ month: 2, year: 2026 }, { origin: "Cartão A" })).toBe(
      "/transactions?origin=Cart%C3%A3o+A&type=EXPENSE&month=2&year=2026"
    );
  });

  it("monta o link de Transações com categoria e mês", () => {
    expect(transactionsHref({ month: 2, year: 2026 }, { categoryId: "uncategorized" })).toBe(
      "/transactions?categoryId=uncategorized&month=2&year=2026"
    );
  });
});

describe("seriesEnd", () => {
  it("mantém as barras no lugar dentro dos últimos doze meses", () => {
    expect(seriesEnd(today, today)).toEqual(today);
    expect(seriesEnd({ month: 1, year: 2026 }, today)).toEqual(today);
  });

  it("recua em blocos de doze meses e acompanha um mês futuro", () => {
    expect(seriesEnd({ month: 12, year: 2025 }, today)).toEqual({ month: 12, year: 2025 });
    expect(seriesEnd({ month: 3, year: 2025 }, today)).toEqual({ month: 12, year: 2025 });
    expect(seriesEnd({ month: 2, year: 2027 }, today)).toEqual({ month: 2, year: 2027 });
  });
});
