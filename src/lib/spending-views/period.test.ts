import { describe, expect, it } from "vitest";
import { toLocalDateString } from "@/lib/utils";
import { comparisonWindow, parsePeriod } from "./period";

const now = new Date("2026-12-22T15:00:00Z");
function windowOf(query: string, at = now) {
  const { period, error } = parsePeriod(new URLSearchParams(query), at);
  expect(error).toBeUndefined();
  const { current, previous, status } = comparisonWindow(period!, at);
  return [...current, ...previous].map(toLocalDateString).concat(status);
}

describe("período anterior equivalente", () => {
  it("mês inteiro compara com o mês anterior inteiro", () => {
    expect(windowOf("month=3&year=2026")).toEqual(["2026-03-01", "2026-03-31", "2026-02-01", "2026-02-28", "closed"]);
    expect(windowOf("month=2&year=2026")).toEqual(["2026-02-01", "2026-02-28", "2026-01-01", "2026-01-31", "closed"]);
    expect(windowOf("month=1&year=2026")).toEqual(["2026-01-01", "2026-01-31", "2025-12-01", "2025-12-31", "closed"]);
    expect(windowOf("month=3&year=2024")).toEqual(["2024-03-01", "2024-03-31", "2024-02-01", "2024-02-29", "closed"]);
  });

  it("período aberto compara até o mesmo dia", () => {
    expect(windowOf("month=12&year=2026")).toEqual(["2026-12-01", "2026-12-22", "2026-11-01", "2026-11-22", "current"]);
    expect(windowOf("startDate=2026-10-01&endDate=2026-12-31")).toEqual(["2026-10-01", "2026-12-22", "2026-07-01", "2026-09-22", "current"]);
    expect(windowOf("startDate=2026-12-20&endDate=2026-12-26")).toEqual(["2026-12-20", "2026-12-22", "2026-12-13", "2026-12-15", "current"]);
  });

  it("vários meses, começo de mês e dias corridos", () => {
    expect(windowOf("startDate=2026-01-01&endDate=2026-03-31")).toEqual(["2026-01-01", "2026-03-31", "2025-10-01", "2025-12-31", "closed"]);
    expect(windowOf("startDate=2026-11-01&endDate=2026-11-15")).toEqual(["2026-11-01", "2026-11-15", "2026-10-01", "2026-10-15", "closed"]);
    expect(windowOf("startDate=2026-01-05&endDate=2026-01-14")).toEqual(["2026-01-05", "2026-01-14", "2025-12-26", "2026-01-04", "closed"]);
  });

  it("período futuro compara inteiro", () => {
    expect(windowOf("month=1&year=2027")).toEqual(["2027-01-01", "2027-01-31", "2026-12-01", "2026-12-31", "future"]);
  });

  it("sem parâmetros usa o mês corrente de Brasília", () => {
    expect(windowOf("", new Date("2027-01-01T01:00:00Z"))).toEqual(["2026-12-01", "2026-12-31", "2026-11-01", "2026-11-30", "current"]);
  });
});
