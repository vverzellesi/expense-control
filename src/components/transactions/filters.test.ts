import { describe, expect, it } from "vitest";
import { describeFilters, emptyFilters, lastMonths, parseFilters, searchesHistory, toApiQuery, toPageQuery } from "./filters";

const today = new Date(2026, 2, 15, 10);
const parse = (query: string) => parseFilters(new URLSearchParams(query), today);

describe("filtros no endereço", () => {
  it("usa o mês atual quando não há período", () => {
    expect(parse("")).toEqual(emptyFilters(today));
    expect(toApiQuery(parse(""), today)).toBe("startDate=2026-03-01&endDate=2026-03-31");
    expect(toPageQuery(parse(""), today)).toBe("");
  });

  it("lê os parâmetros que já existiam", () => {
    const filters = parse(
      "categoryId=uncategorized&type=EXPENSE&origin=Conta+teste&isFixed=true&isInstallment=true&month=2&year=2024"
    );
    expect(filters).toMatchObject({
      categoryId: "uncategorized",
      type: "EXPENSE",
      origin: "Conta teste",
      isFixed: true,
      isInstallment: true,
      month: { month: 2, year: 2024 },
    });
    expect(toApiQuery(filters, today)).toBe(
      "startDate=2024-02-01&endDate=2024-02-29&categoryId=uncategorized&origin=Conta+teste&type=EXPENSE&isFixed=true&isInstallment=true"
    );
  });

  it.each([
    "month=2&year=2026&categoryId=abc&origin=Conta+A%26B&type=INCOME",
    "startDate=2026-01-10&endDate=2026-03-05&search=caf%C3%A9&tag=viagem&minAmount=10&maxAmount=20.5",
    "isFixed=true&isInstallment=true",
  ])("escreve e lê de volta sem perder nada: %s", (query) => {
    const filters = parse(query);
    expect(parse(toPageQuery(filters, today))).toEqual(filters);
  });

  it("ignora valores inválidos", () => {
    expect(
      parse("month=13&year=2026&type=OUTRO&minAmount=abc&maxAmount=-1&startDate=2026-02-31&endDate=2026-03-01")
    ).toEqual(emptyFilters(today));
  });

  it("corrige limites invertidos", () => {
    expect(parse("startDate=2026-03-20&endDate=2026-01-10&minAmount=50&maxAmount=5")).toMatchObject({
      range: { startDate: "2026-01-10", endDate: "2026-03-20" },
      minAmount: "5",
      maxAmount: "50",
    });
  });

  it("trata o intervalo de um mês inteiro como mês", () => {
    expect(parse("startDate=2026-02-01&endDate=2026-02-28")).toMatchObject({
      month: { month: 2, year: 2026 },
      range: null,
    });
  });

  it("com termo, busca em todo o histórico até hoje, na API", () => {
    const filters = parse("month=1&year=2026&search=+padaria+&origin=Conta");
    expect(searchesHistory(filters)).toBe(true);
    expect(toApiQuery(filters, today)).toBe("search=padaria&until=2026-03-15&origin=Conta");
    expect(toPageQuery(filters, today)).toBe("month=1&year=2026&search=+padaria+&origin=Conta");
  });

  it("“Só o mês” busca na lista do mês, que já está na tela", () => {
    const filters = parse("month=1&year=2026&search=padaria&scope=period");
    expect(searchesHistory(filters)).toBe(false);
    expect(toApiQuery(filters, today)).toBe("startDate=2026-01-01&endDate=2026-01-31");
    expect(toPageQuery(filters, today)).toBe("month=1&year=2026&search=padaria&scope=period");
  });

  it("sem termo, o escopo sai do endereço e a tela volta ao mês", () => {
    const filters = parse("month=1&year=2026&scope=period");
    expect(searchesHistory(filters)).toBe(false);
    expect(toPageQuery(filters, today)).toBe("month=1&year=2026");
    expect(parse(toPageQuery(filters, today)).scope).toBe("all");
  });

  it("calcula os últimos meses atravessando o ano", () => {
    expect(lastMonths(6, today)).toEqual({ startDate: "2025-10-01", endDate: "2026-03-15" });
  });
});

describe("etiquetas", () => {
  const labels = (query: string, name?: string) =>
    describeFilters(parse(query), name).map(({ label }) => label.replace(/\s/g, " "));

  it("descreve cada filtro em uso", () => {
    expect(
      labels("startDate=2026-01-10&endDate=2026-03-05&search=caf%C3%A9&scope=period&categoryId=a&origin=Conta&type=TRANSFER&minAmount=10&isFixed=true&isInstallment=true&tag=viagem", "Mercado")
    ).toEqual([
      "10/01/2026 a 05/03/2026", "“café”", "Mercado", "Conta", "Transferências",
      "A partir de R$ 10,00", "Fixas", "Parceladas", "#viagem",
    ]);
    expect(labels("categoryId=uncategorized&maxAmount=20")).toEqual(["Sem categoria", "Até R$ 20,00"]);
    expect(labels("minAmount=1&maxAmount=2")).toEqual(["R$ 1,00 a R$ 2,00"]);
    expect(labels("month=1&year=2026")).toEqual([]);
    // No histórico, o intervalo não vale e não aparece.
    expect(labels("startDate=2026-01-10&endDate=2026-03-05&search=caf%C3%A9")).toEqual(["“café”"]);
  });

  it("remover todas volta aos filtros vazios do mês", () => {
    const filters = parse("month=1&year=2026&search=x&categoryId=a&origin=b&type=INCOME&minAmount=1&maxAmount=2&isFixed=true&isInstallment=true&tag=c");
    const cleared = describeFilters(filters).reduce((current, { clear }) => ({ ...current, ...clear }), filters);
    expect(cleared).toEqual(parse("month=1&year=2026"));
  });
});
