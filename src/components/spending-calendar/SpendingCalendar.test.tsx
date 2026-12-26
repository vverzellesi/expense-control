import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSpendingLedger, type SpendingTransaction } from "@/lib/spending";
import { buildDaily } from "@/lib/spending-views/daily";
import { parsePeriod } from "@/lib/spending-views/period";

const nav = vi.hoisted(() => ({ query: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, useSearchParams: () => new URLSearchParams(nav.query) }));
vi.mock("@/lib/hooks/useSpacePermissions", () => ({ useSpacePermissions: () => ({ canEditTransactions: true }) }));

import { ExploreSpending } from "@/components/spending/ExploreSpending";
import { scaleLabels } from "./levels";
import { weekdayInsight, weekendInsight } from "./Trends";
import { calendarHref, calendarQuery, parseCalendarView } from "./view";

const NOW = new Date(2026, 11, 23, 15);
const TODAY = { month: 12, year: 2026 };
const spend = (id: string, month: number, day: number, description: string, amount: number): SpendingTransaction => ({
  id, description, amount: -amount, date: new Date(2026, month - 1, day, 12), type: "EXPENSE", origin: "Cartão A",
  categoryId: "mercado", category: { name: "Mercado", color: "#000000" },
});
const TRANSACTIONS = [
  spend("a", 12, 5, "Mercado Aurora", 180), spend("b", 12, 5, "Feira Verde", 20), spend("c", 12, 21, "Mercado Aurora", 50), spend("d", 12, 28, "Feira Verde", 25),
];
let failing = false;
let requests: string[];

async function open(query: string) {
  nav.query = query;
  const view = render(<ExploreSpending />);
  await waitFor(() => expect(screen.queryByText("Carregando calendário...")).toBeNull());
  return view;
}
const text = (element: HTMLElement) => element.textContent?.replace(/\s/g, " ") ?? "";
const target = (mock: typeof nav.push) => new URLSearchParams(mock.mock.calls.at(-1)![0].split("?")[1]);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  [nav.push, nav.replace, nav.back].forEach((mock) => mock.mockReset());
  failing = false;
  requests = [];
  global.fetch = vi.fn(async (url: string) => {
    const { pathname, searchParams } = new URL(url, "http://localhost");
    requests.push(url);
    if (pathname !== "/api/spending/calendar") return { ok: true, json: async () => (pathname === "/api/categories" ? [] : {}) };
    const data = buildDaily(buildSpendingLedger({ transactions: TRANSACTIONS }).expenses, {
      period: parsePeriod(searchParams, NOW).period!, now: NOW, dataStart: new Date(2026, 10, 1),
      filters: { categoryId: searchParams.get("categoryId"), merchant: searchParams.get("merchant"), origin: searchParams.get("origin"), everyday: searchParams.get("everyday") === "true" },
    });
    return { ok: !failing, status: failing ? 500 : 200, json: async () => data };
  }) as unknown as typeof fetch;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("endereço do calendário", () => {
  it("ida e volta preservam filtros e dia", () => {
    const view = parseCalendarView(new URLSearchParams("month=12&year=2026&categoryId=a%26b&merchant=P%C3%A3o&origin=Conta+B&everyday=true&day=2026-12-05"), TODAY);
    expect(view).toMatchObject({ categoryId: "a&b", merchant: "Pão", origin: "Conta B", everyday: true, day: "2026-12-05" });
    expect(parseCalendarView(new URLSearchParams(calendarHref(view).split("?")[1]), TODAY)).toEqual(view);
  });

  it.each(["2026-11-05", "2026-12-32", "2026-12-00", "2026-12-5", "x"])("ignora dia fora do mês: %s", (day) => {
    expect(parseCalendarView(new URLSearchParams("month=12&year=2026&day=" + day), TODAY).day).toBeNull();
  });

  it("o recorte longo pede o intervalo", () => {
    const view = parseCalendarView(new URLSearchParams("month=12&year=2026&span=12m"), TODAY);
    expect(calendarQuery(view, TODAY)).toBe("/api/spending/calendar?startDate=2026-01-01&endDate=2026-12-31");
  });
});

describe("tela", () => {
  it("mostra o valor de cada dia e os maiores dias", async () => {
    await open("month=12&year=2026&display=calendar");
    const grid = screen.getByRole("grid", { name: "Gasto por dia em dezembro de 2026" });
    expect(within(grid).getByRole("button", { name: /^5 de dezembro, sábado: R\$\s200,00, 2 compras$/ })).toHaveTextContent("200");
    expect(within(grid).getByRole("button", { name: /^23 de dezembro/ })).toHaveAttribute("aria-current", "date");
    // Dia que não chegou não abre, a não ser que já tenha lançamento.
    expect(within(grid).queryByRole("button", { name: /^27 de dezembro/ })).toBeNull();
    expect(within(grid).getByRole("button", { name: /^28 de dezembro.*já lançados/ })).toBeInTheDocument();
    expect(text(screen.getByRole("region", { name: "Resumo" }))).toContain("R$250,00");
    expect(text(screen.getByRole("region", { name: "Resumo" }))).toContain("21 de 23");
    expect(screen.getByRole("heading", { name: "Maiores dias" })).toBeInTheDocument();
    expect(screen.getByText("Principal: Mercado Aurora", { selector: "li:first-child *" })).toBeInTheDocument();
  });

  it("tocar no dia grava no endereço e o dia aberto lista os lançamentos", async () => {
    const { unmount } = await open("month=12&year=2026&display=calendar");
    fireEvent.click(screen.getByRole("button", { name: /^5 de dezembro/ }));
    expect(target(nav.replace).get("day")).toBe("2026-12-05");
    unmount();
    await open("month=12&year=2026&display=calendar&day=2026-12-05");
    const day = screen.getByRole("region", { name: "Sábado, 5 de dezembro" });
    expect(within(day).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(within(day).getByRole("button", { name: /Feira Verde/ }));
    expect(target(nav.push).get("transactionId")).toBe("b");
    expect(target(nav.push).get("day")).toBe("2026-12-05");
  });

  it("as setas andam pelos dias que abrem", async () => {
    await open("month=12&year=2026&display=calendar&day=2026-12-05");
    const day = screen.getByRole("button", { name: /^5 de dezembro/ });
    expect(day).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(day, { key: "ArrowDown" });
    expect(document.activeElement).toHaveAttribute("data-date", "2026-12-12");
    fireEvent.keyDown(screen.getByRole("button", { name: /^23 de dezembro/ }), { key: "ArrowRight" });
    expect(document.activeElement).toHaveAttribute("data-date", "2026-12-28");
  });

  it("filtra pelo endereço e limpa tudo de uma vez", async () => {
    await open("month=12&year=2026&display=calendar&merchant=FEIRA+VERDE&everyday=true");
    expect(requests.some((url) => url.includes("merchant=FEIRA+VERDE") && url.includes("everyday=true"))).toBe(true);
    expect(text(screen.getByRole("region", { name: "Resumo" }))).toContain("com estes filtros");
    fireEvent.click(screen.getByRole("switch", { name: /Só o dia a dia/ }));
    expect(target(nav.replace).has("everyday")).toBe(false);
    expect(target(nav.replace).get("merchant")).toBe("FEIRA VERDE");
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(target(nav.replace).has("merchant")).toBe(false);
  });

  it("em 12 meses, o mês abre o calendário dele", async () => {
    await open("month=12&year=2026&span=12m&display=calendar");
    const months = screen.getAllByRole("button", { name: /^Abrir / });
    expect(months).toHaveLength(12);
    fireEvent.click(months[11]);
    expect(Object.fromEntries(target(nav.push))).toEqual({ month: "12", year: "2026", display: "calendar" });
  });

  it("alterna com o resumo levando categoria e estabelecimento", async () => {
    await open("month=12&year=2026&display=calendar&categoryId=mercado&origin=Cart%C3%A3o+A&day=2026-12-05");
    fireEvent.click(screen.getByRole("radio", { name: "Resumo" }));
    expect(Object.fromEntries(target(nav.push))).toEqual({ month: "12", year: "2026", categoryId: "mercado" });
  });

  it("mostra a falha e busca de novo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    failing = true;
    await open("month=12&year=2026&display=calendar");
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar o calendário");
    failing = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("grid")).toBeInTheDocument();
  });
});

describe("frases", () => {
  const weekday = (index: number, average: number, peak: number) => ({
    weekday: index, average, days: 4, total: average * 4, habit: null, peak: { date: "2026-12-05", total: peak },
  });

  it("diz quando um único dia explica o dia da semana", () => {
    expect(weekdayInsight([weekday(6, 100, 390), weekday(1, 10, 10)])).toMatch(/^Sábado tem a maior média, R\$\s100,00 por dia, puxada por 5 de dezembro/);
    expect(weekdayInsight([weekday(5, 100, 120), weekday(1, 10, 10)])).toMatch(/^Sexta tem a maior média, R\$\s100,00 por dia\.$/);
    expect(weekdayInsight([weekday(5, 100, 120)])).toBeNull();
  });

  it("não dá percentual sem sentido quando há estorno", () => {
    expect(weekendInsight({ average: 10, weekdayAverage: 5, share: 130 })).not.toContain("%");
    expect(weekendInsight({ average: -3, weekdayAverage: 5, share: 10 })).toBeNull();
  });

  it("a legenda esconde faixas vazias", () => {
    expect(scaleLabels([20, 30, 40]).map(({ label }) => label)).toEqual(["até 20", "20 a 30", "30 a 40", "mais de 40"]);
    expect(scaleLabels([50, 50, 50]).map(({ level }) => level)).toEqual([1, 4]);
  });
});
