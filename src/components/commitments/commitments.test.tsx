import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommitmentsResponse, InstallmentCommitment, RecurringCommitment } from "@/lib/commitments/types";

const state = vi.hoisted(() => ({ canEdit: true, toast: vi.fn() }));
vi.mock("@/lib/hooks/useSpacePermissions", () => ({
  useSpacePermissions: () => ({ canEditTransactions: state.canEdit }),
}));
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: state.toast }) }));

import { MonthlyBars } from "@/components/common";
import CommitmentsPage from "@/app/compromissos/page";
import { dropText } from "./CommitmentsHero";
import {
  alertFor,
  chartMonths,
  daysBetween,
  findDrop,
  groupByDue,
  incomeShare,
  itemsToCheck,
  monthAdjustment,
  monthInText,
  monthItems,
  monthTotals,
  remainingFrom,
} from "./month-view";

const TODAY = "2026-12-23";

function recurring(id: string, overrides: Partial<RecurringCommitment> = {}): RecurringCommitment {
  return {
    id, description: id, origin: "Conta Exemplo", categoryName: null, categoryColor: null, dayOfMonth: 10,
    monthlyAmount: 100, annualAmount: 1200, lastChargeDate: "2026-12-10", nextChargeDate: "2027-01-10",
    futureAmount: overrides.monthlyAmount ?? 100, futureMethod: "last",
    classification: { kind: "fixed", reason: "UNKNOWN_SERVICE", message: "Tratada como conta fixa.", service: null },
    ...overrides,
  };
}

const subscription = (id: string, overrides: Partial<RecurringCommitment> = {}) =>
  recurring(id, {
    classification: { kind: "subscription", reason: "DECLARED", message: "É uma assinatura.", service: null },
    ...overrides,
  });

/** Três parcelas de 200: uma paga, uma a vencer neste mês e uma em janeiro. */
function purchase(overrides: Partial<InstallmentCommitment> = {}): InstallmentCommitment {
  return {
    id: "sofa", source: "group", description: "Sofá", origin: "Cartão Exemplo", categoryName: null, categoryColor: null,
    monthlyAmount: 200, currentInstallment: 1, totalInstallments: 3, remainingInstallments: 2, remainingAmount: 400,
    startDate: "2026-11-28", endDate: "2027-01-28", endMonth: "2027-01", isActive: true,
    parcels: [
      { number: 1, date: "2026-11-28", amount: 200, status: "charged", transactionId: "p1" },
      { number: 2, date: "2026-12-28", amount: 200, status: "recorded", transactionId: "p2" },
      { number: 3, date: "2027-01-28", amount: 200, status: "projected", transactionId: null },
    ],
    ...overrides,
  };
}

/** Dezembro: aluguel pago, academia vencida, revista amanhã, sofá dia 28 e um seguro sem cadastro. */
function response(overrides: Partial<CommitmentsResponse> = {}): CommitmentsResponse {
  return {
    currentMonth: "2026-12",
    months: [
      { month: "2026-12", label: "Dez/26", total: 550, fixed: 250, subscriptions: 100, installments: 200, charged: 150 },
      { month: "2027-01", label: "Jan/27", total: 500, fixed: 200, subscriptions: 100, installments: 200, charged: 0 },
    ],
    installments: [purchase()],
    releaseCurve: [
      { month: "2027-01", label: "Jan/27", released: 0, cumulative: 0, purchaseIds: [] },
      { month: "2027-02", label: "Fev/27", released: 200, cumulative: 200, purchaseIds: ["sofa"] },
    ],
    subscriptions: [
      subscription("Revista", { dayOfMonth: 24, lastChargeDate: "2026-11-24", nextChargeDate: "2026-12-24" }),
    ],
    fixed: [
      recurring("Aluguel"),
      recurring("Academia", { dayOfMonth: 20, lastChargeDate: "2026-11-20", nextChargeDate: "2026-12-20" }),
    ],
    unlinkedCharges: [
      { transactionId: "u1", description: "Seguro", kind: "fixed", month: "2026-12", date: "2026-12-05", amount: 50 },
    ],
    priceIncreases: [],
    possibleDuplicates: [],
    totals: {
      subscriptions: { monthly: 100, annual: 1200, incomePercentage: 10 },
      fixed: { monthly: 200, annual: 2400, incomePercentage: 20 },
      installments: { monthly: 200, annual: 200, incomePercentage: 20 },
      committed: { monthly: 500, annual: 3800, incomePercentage: 50 },
    },
    income: { monthlyAverage: 1000, periodStart: "2026-09", periodEnd: "2026-11", monthsConsidered: 3, unavailableReason: null },
    excluded: [],
    ...overrides,
  };
}

const increase = (recurringId: string, kind: "fixed" | "subscription", percentage: number, monthlyDifference = 20) => ({
  recurringId, description: recurringId, kind, previousAmount: 80, currentAmount: 100, changedAt: "2026-11-10",
  monthlyDifference, annualDifference: monthlyDifference * 12, percentage,
});

describe("regras do mês", () => {
  it("nos meses futuros, a fixa que varia vale pela mediana e diz isso", () => {
    const data = response({ fixed: [recurring("Aluguel"), recurring("Energia", { monthlyAmount: 200, futureAmount: 150, futureMethod: "median" })] });
    const energia = (month: string) => monthItems(data, month, TODAY).find(({ description }) => description === "Energia")!;
    expect(energia("2026-12")).toMatchObject({ amount: 200 });
    expect(energia("2026-12").estimate).toBeUndefined();
    expect(energia("2027-01")).toMatchObject({ amount: 150, estimate: "valor varia, estimativa pela mediana de 3 meses" });
    // Depois da última parcela, o total do mês também usa o valor futuro.
    expect(monthTotals(data, "2027-03")).toMatchObject({ fixed: 250, subscriptions: 100 });
  });

  it("fecha com o total da API no mês corrente e nos futuros", () => {
    const data = response();
    for (const month of ["2026-12", "2027-01", "2027-02"]) {
      expect(monthAdjustment(monthItems(data, month, TODAY), monthTotals(data, month))).toEqual({ paid: 0, due: 0 });
    }
  });

  it("mostra a diferença quando a API contou uma cobrança a mais", () => {
    const data = response();
    data.months[0] = { ...data.months[0], total: 589.9, fixed: 289.9, charged: 189.9 };
    expect(monthAdjustment(monthItems(data, "2026-12", TODAY), data.months[0])).toEqual({ paid: 39.9, due: 0 });
  });

  it("separa vencidas, próximos dias, resto do mês e pagas", () => {
    const groups = groupByDue(monthItems(response(), "2026-12", "2026-12-20"), "2026-12-21");
    const names = (list: { description: string }[]) => list.map(({ description }) => description);
    expect(names(groups.overdue)).toEqual(["Academia"]);
    expect(names(groups.nextDays)).toEqual(["Revista", "Sofá"]);
    expect(names(groups.later)).toEqual([]);
    expect(names(groups.paid)).toEqual(["Aluguel", "Seguro"]);
  });

  it("limita o dia ao fim do mês futuro", () => {
    const data = response({ fixed: [recurring("Aluguel", { dayOfMonth: 31, nextChargeDate: "2027-01-31" })] });
    const dateIn = (month: string) =>
      monthItems(data, month, TODAY).find(({ description }) => description === "Aluguel")?.date;
    expect(dateIn("2027-01")).toBe("2027-01-31");
    expect(dateIn("2027-02")).toBe("2027-02-28");
  });

  it("completa oito meses só com as recorrentes depois da última parcela", () => {
    const months = chartMonths(response());
    expect(months.map(({ value }) => value)).toEqual([550, 500, 300, 300, 300, 300, 300, 300]);
    expect(months[7]).toMatchObject({ month: 7, year: 2027 });
  });

  it("diz quando o valor cai, por uma regra fixa", () => {
    const data = response();
    expect(findDrop(data)).toMatchObject({ month: "2027-02", amount: 200 });
    expect(dropText(data)).toBe("O valor cai R$\u00a0200,00 a partir de fevereiro, com o fim de Sofá.");
    expect(dropText(response({ installments: [], releaseCurve: [] }))).toContain("Sem parcelas em aberto");
    expect(dropText(data, "2027-01")).toContain("já em fevereiro");
    expect(dropText(data, "2027-02")).toContain("Sem parcelas em aberto");
    const raw = response({ installments: [purchase({ description: "PAYPAL *SOFA EXEMPLO SAO PAULO BRA" })] });
    expect(dropText(raw)).toContain("com o fim de Sofa Exemplo.");
  });

  it("não anuncia queda quando outra compra ocupa o lugar da que terminou", () => {
    const data = response();
    data.months.push({ month: "2027-02", label: "Fev/27", total: 500, fixed: 200, subscriptions: 100, installments: 200, charged: 0 });
    expect(findDrop(data)).toBeNull();
  });

  it("escolhe o alerta mais importante da linha", () => {
    const data = response({
      priceIncreases: [increase("Academia", "fixed", 25), increase("Aluguel", "fixed", 5, 4), increase("Revista", "subscription", 5)],
    });
    const alert = (name: string) =>
      alertFor(monthItems(data, "2026-12", TODAY).find(({ description }) => description === name)!, data, TODAY);
    expect(alert("Academia")).toEqual({ text: "Ainda não apareceu", tone: "warning" });
    expect(alert("Revista")).toEqual({ text: "Subiu 20,00", tone: "warning" });
    expect(alert("Aluguel")).toBeNull();
    expect(alert("Sofá")).toBeNull();
    expect(alertFor(monthItems(response(), "2026-12", TODAY).find(({ description }) => description === "Revista")!, response(), TODAY))
      .toEqual({ text: "Vence amanhã", tone: "muted" });
  });

  it("calcula percentual, datas e o que falta", () => {
    expect(incomeShare(response(), 550)).toBe(55);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(monthInText("2027-11", "2026-12")).toBe("novembro");
    expect(monthInText("2027-12", "2026-12")).toBe("dezembro de 2027");
    expect(remainingFrom(purchase(), "2026-12")).toBe(400);
    expect(remainingFrom(purchase(), "2027-01")).toBe(200);
  });

  it("põe primeiro o que parece já pago e ordena o resto por impacto", () => {
    const data = response({
      priceIncreases: [
        increase("Aluguel", "fixed", 5, 4),
        increase("Academia", "fixed", 12, 8),
        increase("Revista", "subscription", 4, 15),
      ],
      possibleDuplicates: [{ service: "Música", recurringIds: ["Revista", "Outra"], month: "2026-11", possibleMonthlySaving: 30, message: "" }],
      forecast: {
        asOf: TODAY, minimum: 300, maximum: 400, cashBills: [],
        reviews: [{ recurringId: "Academia", recordedDate: "2026-12-19", recordedAmount: 100, amount: 100, reason: "", method: "fixed" }],
      },
    });
    const items = itemsToCheck(data, "2026-12");
    expect(items.map(({ title, impact }) => [title, impact])).toEqual([
      // O aumento de R$ 8 sai, mesmo com 12%: menos de R$ 10 não pede atenção.
      ["Academia", 100], ["Música", 30], ["Revista", 15],
    ]);
    expect(`${items[0].lead} ${items[0].detail}`).toBe("Parece já pago em 19/12. Se for outra cobrança, some R$\u00a0100,00.");
    expect(itemsToCheck(data, "2027-01").map(({ title }) => title)).toEqual(["Música", "Revista"]);
  });

  it("mostra só aumentos dos últimos 3 meses", () => {
    const old = { ...increase("Aluguel", "fixed", 25), changedAt: "2026-09-10" };
    const recent = { ...increase("Revista", "subscription", 25), changedAt: "2026-10-10" };
    expect(itemsToCheck(response({ priceIncreases: [old, recent] }), "2026-12").map(({ title }) => title)).toEqual(["Revista"]);
  });
});

it("MonthlyBars escreve o valor abreviado só quando pedido", () => {
  const months = [{ month: 1, year: 2027, value: 3940 }, { month: 2, year: 2027, value: 123456 }];
  const { rerender } = render(<MonthlyBars months={months} selected={months[0]} />);
  expect(screen.queryByText("3,9 mil")).toBeNull();
  rerender(<MonthlyBars months={months} selected={months[0]} showValues />);
  expect(screen.getAllByText("3,9 mil").length).toBeGreaterThan(0);
  expect(screen.getAllByText("123 mil").length).toBeGreaterThan(0);
});

describe("/compromissos", () => {
  let data: CommitmentsResponse;
  let fetchMock: ReturnType<typeof createFetchMock>;
  const reply = (body: unknown, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T15:00:00Z") });
    window.history.replaceState(null, "", "/compromissos");
    state.canEdit = true;
    data = response();
    fetchMock = createFetchMock();
    global.fetch = fetchMock as unknown as typeof fetch;
    return () => {
      vi.useRealTimers();
    };
  });

  function createFetchMock() {
    return vi.fn((url: string, init?: RequestInit) => {
      if (url === "/api/commitments") return reply(data);
      if (init?.method) return reply({ success: true });
      return reply({
        id: "Academia", description: "Academia", defaultAmount: 90, dayOfMonth: 20, type: "EXPENSE",
        origin: "Conta Exemplo", categoryId: null, autoGenerate: true, isActive: true,
        transactions: [
          { id: "c1", date: "2026-11-20T12:00:00", amount: -100, deletedAt: null },
          { id: "c2", date: "2026-10-20T12:00:00", amount: -77, deletedAt: "2026-10-21T12:00:00" },
        ],
      });
    });
  }

  async function open() {
    render(<CommitmentsPage />);
    await screen.findByRole("region", { name: "Resumo de dezembro" });
  }
  const summary = () => screen.getByRole("region", { name: /Resumo de/ });
  const text = (element: HTMLElement) => element.textContent?.replace(/\s/g, " ");
  const callsWith = (method: string) => fetchMock.mock.calls.filter(([, init]) => init?.method === method);

  it("mostra o que vence, o pago, o total e a renda", async () => {
    await open();
    expect(text(summary())).toContain("Ainda vence até 31 de dezembroR$400,00");
    expect(text(summary())).toContain("Registrado150,00");
    expect(text(summary())).toContain("Total de dezembro550,00");
    expect(text(summary())).toContain("55% da renda média");
    expect(screen.getByRole("region", { name: "Esperado, ainda não apareceu" })).toHaveTextContent("Academia");
  });

  it("tira do topo o que parece já pago e mostra como primeiro item a conferir", async () => {
    data.forecast = {
      asOf: TODAY, minimum: 300, maximum: 400,
      reviews: [{ recurringId: "Academia", recordedDate: "2026-12-19", recordedAmount: 104.12, amount: 100,
        reason: "Mesma origem, descrição e valor.", method: "boleto" }],
      cashBills: [{ card: "Azul & Cia", amount: 350, date: "2026-12-28" }],
    };
    data.months[0] = { ...data.months[0], fixed: 150, total: 450 };
    data.priceIncreases = [increase("Aluguel", "fixed", 25)];
    await open();
    expect(text(summary())).toContain("R$300,00");
    expect(summary()).not.toHaveTextContent("400,00");
    expect(screen.queryByText("Conferir previsão")).toBeNull();
    const toCheck = screen.getByRole("heading", { name: "Para conferir" }).closest("section")!;
    const rows = within(toCheck).getAllByRole("listitem");
    expect(text(rows[0])).toContain("Parece já pago em 19/12. Se for outra cobrança, some R$ 100,00.");
    expect(rows[1]).toHaveTextContent("Subiu 20,00");
    const notes = screen.getByText("Como o valor é calculado").closest("details")!;
    expect(within(notes).getByRole("link", { name: /Azul/ })).toHaveAttribute("href", "/bills?month=12&year=2026&origin=Azul%20%26%20Cia");
    expect(screen.queryByRole("region", { name: "Esperado, ainda não apareceu" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /^janeiro de 2027/ }));
    expect(screen.queryByText(/Parece já pago/)).toBeNull();
  });

  it("omite o percentual sem permissão para ver renda", async () => {
    data.income = { monthlyAverage: null, periodStart: null, periodEnd: null, monthsConsidered: 0, unavailableReason: "NOT_ALLOWED" };
    await open();
    expect(summary()).not.toHaveTextContent(/renda|55%/);
    expect(summary()).toHaveTextContent("O valor cai");
  });

  it("simula vários cortes sem gravar e limpa a seleção ao sair", async () => {
    data.subscriptions.push(subscription("Música", { monthlyAmount: 19.99, annualAmount: 239.88 }));
    data.totals.subscriptions = { monthly: 119.99, annual: 1439.88, incomePercentage: 12 };
    data.totals.committed.monthly = 519.99;
    await open();
    fireEvent.click(screen.getByRole("radio", { name: "Assinaturas" }));
    expect(screen.getByText("12% da renda média")).toBeVisible();
    const start = () => fireEvent.click(screen.getByRole("button", { name: "Simular corte" }));
    start();
    fireEvent.click(screen.getByRole("checkbox", { name: /Revista/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Música/ }));
    const result = text(screen.getByRole("status"));
    expect(result).toContain("R$ 119,99 por mês");
    expect(result).toContain("R$ 1.439,88 por ano");
    expect(result).toContain("de R$ 519,99 para R$ 400,00");
    fireEvent.click(screen.getByRole("button", { name: "Sair da simulação" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    start();
    expect(screen.getAllByRole("checkbox", { checked: false })).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("permite só uma seleção por duplicidade e exclui cobranças parceladas", async () => {
    data.subscriptions.push(subscription("Outra"), subscription("Curso", {
      charges: [{ date: "2026-12-10", amount: 100, isInstallment: true }],
    }));
    data.possibleDuplicates = [{ service: "Revista", recurringIds: ["Revista", "Outra"], month: "2026-11", possibleMonthlySaving: 100, message: "" }];
    await open();
    fireEvent.click(screen.getByRole("radio", { name: "Assinaturas" }));
    fireEvent.click(screen.getByText("Simular corte"));
    fireEvent.click(screen.getByRole("checkbox", { name: /Revista/ }));
    expect(screen.getByRole("checkbox", { name: /Outra/ })).toBeDisabled();
    expect(screen.queryByRole("checkbox", { name: /Curso/ })).toBeNull();
    expect(text(screen.getByRole("status"))).toContain("R$ 100,00 por mês");
  });

  it.each(["NO_INCOME", "NOT_ALLOWED"] as const)("omite o peso das assinaturas com %s", async (reason) => {
    data.income = { ...data.income, monthlyAverage: null, unavailableReason: reason };
    await open();
    fireEvent.click(screen.getByRole("radio", { name: "Assinaturas" }));
    expect(screen.queryByText(/da renda média/)).toBeNull();
  });

  it("troca o tipo e guarda no endereço", async () => {
    await open();
    fireEvent.click(screen.getByRole("radio", { name: "Assinaturas" }));
    expect(screen.getByText(/por mês ·/)).toHaveTextContent("R$100,00 por mês · R$1.200,00 por ano");
    expect(window.location.search).toBe("?ver=assinaturas");
    fireEvent.click(screen.getByRole("radio", { name: "Parcelas" }));
    expect(screen.getByText("Ainda faltam 400,00")).toBeInTheDocument();
    expect(screen.getByText("Parcela 2 de 3 · até janeiro")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Fixas" }));
    expect(screen.getByRole("region", { name: "Sem cadastro" })).toHaveTextContent("Seguro");
  });

  it("abre um mês futuro pela barra", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /^janeiro de 2027/ }));
    expect(text(summary())).toContain("Já comprometido em janeiroR$500,00");
    expect(summary()).not.toHaveTextContent("Já pago");
    expect(window.location.search).toBe("?mes=2027-01");
  });

  it("tenta de novo depois de um erro", async () => {
    fetchMock.mockImplementationOnce(() => reply({}, false));
    render(<CommitmentsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("region", { name: "Resumo de dezembro" })).toBeInTheDocument();
  });

  it("orienta quem ainda não tem compromissos", async () => {
    data = response({ fixed: [], subscriptions: [], installments: [], unlinkedCharges: [], releaseCurve: [] });
    render(<CommitmentsPage />);
    expect(await screen.findByText("Nada comprometido por enquanto")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gerenciar" })).toBeInTheDocument();
  });

  it("explica as faturas fora do total e os lançamentos sem cadastro", async () => {
    data.excluded = [{ type: "recurring", id: "f", description: "Fatura Exemplo", monthlyAmount: 900, reason: "BILL_ALREADY_COUNTED", message: "" }];
    await open();
    const notes = screen.getByText("Como o valor é calculado").closest("details")!;
    expect(notes).not.toHaveAttribute("open");
    expect(notes).toHaveTextContent("Fatura Exemplo");
    expect(notes).toHaveTextContent("o mesmo gasto duas vezes");
    expect(notes).toHaveTextContent("Um lançamento está marcado como fixo ou parcelado, mas sem cadastro");
  });

  it("avisa aumento e duplicidade com palavras", async () => {
    data.priceIncreases = [increase("Aluguel", "fixed", 25)];
    data.possibleDuplicates = [{ service: "Revista", recurringIds: ["Revista", "Outra"], month: "2026-11", possibleMonthlySaving: 30, message: "" }];
    await open();
    expect(screen.getAllByText("Possível duplicada.")[0]).toHaveClass("text-warning");
    expect(screen.getAllByText("Subiu 20,00")[0]).toHaveClass("text-warning");
  });

  it("mostra até 5 itens para conferir e o resto em Ver todos", async () => {
    data.priceIncreases = ["A", "B", "C", "D", "E", "F", "G"].map((name, index) => ({
      ...increase(name, "subscription", 25, 10 + index),
    }));
    await open();
    const toCheck = () => screen.getByRole("heading", { name: "Para conferir" }).closest("section")!;
    expect(within(toCheck()).getAllByRole("listitem")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Ver todos (7)" }));
    expect(within(toCheck()).getAllByRole("listitem")).toHaveLength(7);
    expect(screen.getByRole("button", { name: "Mostrar menos" })).toHaveAttribute("aria-expanded", "true");
  });

  async function openPanel(name: RegExp) {
    await open();
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name })[0]);
    });
    return screen.getByRole("dialog");
  }

  it("mostra as cobranças, sem as que estão na lixeira, e lança a do mês", async () => {
    const panel = await openPanel(/Academia/);
    expect(await within(panel).findByText("Cobranças")).toBeInTheDocument();
    expect(within(panel).queryByText("77")).toBeNull();
    expect(within(panel).getByRole("link", { name: "Editar" })).toHaveAttribute("href", "/recurring?editar=Academia");
    fireEvent.click(within(panel).getByRole("button", { name: "Lançar em dezembro" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Lançar" }));
    await waitFor(() => expect(callsWith("POST")).toHaveLength(1));
    const [url, init] = callsWith("POST")[0];
    expect(url).toBe("/api/recurring/Academia/generate");
    expect(JSON.parse(String(init?.body))).toEqual({ month: 12, year: 2026, amount: 100 });
  });

  it("desativa mantendo o cadastro e só depois de confirmar", async () => {
    const panel = await openPanel(/Academia/);
    await within(panel).findByText("Cobranças");
    fireEvent.click(within(panel).getByRole("button", { name: "Desativar" }));
    expect(callsWith("PUT")).toHaveLength(0);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Desativar" }));
    await waitFor(() => expect(callsWith("PUT")).toHaveLength(1));
    expect(JSON.parse(String(callsWith("PUT")[0][1]?.body))).toMatchObject({ defaultAmount: 90, dayOfMonth: 20, isActive: false });
  });

  it("mostra o histórico da compra e cancela as futuras", async () => {
    const panel = await openPanel(/^28 dez\s*Sofá/);
    expect(panel).toHaveTextContent("1 de 3 parcelas registradas");
    expect(panel).toHaveTextContent("Libera a partir de fevereiro");
    expect(panel).toHaveTextContent("3 de 3, prevista");
    fireEvent.click(within(panel).getByRole("button", { name: "Cancelar futuras" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar parcelas" }));
    await waitFor(() => expect(callsWith("POST")[0]?.[0]).toBe("/api/installments/sofa/cancel"));
  });

  it("mantém o painel aberto e avisa quando a ação falha", async () => {
    const panel = await openPanel(/^28 dez\s*Sofá/);
    fetchMock.mockImplementationOnce(() => reply({ error: "Parcelamento não encontrado" }, false));
    fireEvent.click(within(panel).getByRole("button", { name: "Excluir" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Excluir" }));
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ description: "Parcelamento não encontrado", variant: "destructive" }))
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("leva a compra avulsa para os formulários de Parcelas", async () => {
    data.installments = [purchase({ source: "standalone" })];
    const panel = await openPanel(/^28 dez\s*Sofá/);
    expect(within(panel).getByRole("link", { name: "Corrigir parcelas" })).toHaveAttribute("href", "/installments?editar=sofa");
    expect(within(panel).getByRole("link", { name: "Cancelar futuras" })).toHaveAttribute("href", "/installments?cancelar=sofa");
    expect(within(panel).queryByRole("button", { name: "Excluir" })).toBeNull();
  });

  it("esconde as ações de quem só pode ver", async () => {
    state.canEdit = false;
    const panel = await openPanel(/^28 dez\s*Sofá/);
    expect(within(panel).queryByRole("button", { name: /Cancelar|Excluir/ })).toBeNull();
  });
});
