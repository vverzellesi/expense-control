import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SpacePermissions } from "@/lib/space-context";
import type { Row } from "../mocks/memory-db";

/** Rota de compromissos sobre um banco em memória que aplica dono, datas e exclusão. */

const { db, context } = vi.hoisted(() => ({
  db: { transaction: [], billPayment: [], installment: [], recurringExpense: [], origin: [], settings: [] } as Record<string, Record<string, unknown>[]>,
  context: { userId: "user-1", spaceId: null as string | null, role: null as "ADMIN" | "MEMBER" | "LIMITED" | null, error: null as string | null },
}));

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/auth-utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-utils")>()),
  getAuthContext: vi.fn(async () => {
    if (context.error) throw new Error(context.error);
    return {
      userId: context.userId,
      spaceId: context.spaceId,
      permissions: context.role ? new SpacePermissions(context.role) : null,
      ownerFilter: context.spaceId ? { spaceId: context.spaceId } : { userId: context.userId },
    };
  }),
}));

vi.mock("@/lib/db", async () => ({ default: (await import("../mocks/memory-db")).createMemoryPrisma(db) }));

import { GET } from "@/app/api/commitments/route";
import { GET as installmentsReport } from "@/app/api/reports/installments/route";
import { dueThisMonth } from "@/components/month-overview/view";
import { monthItems } from "@/components/commitments/month-view";
import type { CommitmentsResponse } from "@/lib/commitments/types";

const noon = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12);

function add(overrides: Row = {}): Row {
  const row = {
    id: "t" + (db.transaction.length + 1), description: "Loja Exemplo", amount: -100, date: noon(2026, 12, 10), type: "EXPENSE",
    origin: "Cartão Exemplo", categoryId: null, category: null, isFixed: false, isInstallment: false, installmentId: null,
    currentInstallment: null, totalInstallments: null, recurringExpenseId: null, installment: null, investmentTransaction: null,
    pluggyLinks: [], deletedAt: null, isPrivate: false, userId: "user-1", spaceId: null,
    createdByUserId: overrides.userId ?? "user-1", ...overrides,
  };
  db.transaction.push(row);
  return row;
}

/** Compra com grupo e todas as parcelas gravadas. */
function addPurchase(id: string, start: Date, total: number, amount: number, owner: Row = {}, stored = total) {
  const installment = { id, description: "Compra " + id, totalInstallments: total, installmentAmount: amount, startDate: start, origin: "Cartão Exemplo", userId: "user-1", spaceId: null, ...owner };
  db.installment.push(installment);
  for (let n = 1; n <= stored; n++) {
    const lastDay = new Date(start.getFullYear(), start.getMonth() + n, 0).getDate();
    add({
      description: "Compra " + id + " " + n + "/" + total, amount: -amount, isInstallment: true, installmentId: id, currentInstallment: n, installment,
      date: new Date(start.getFullYear(), start.getMonth() + n - 1, Math.min(start.getDate(), lastDay), 12), ...owner,
    });
  }
}

function addRecurring(id: string, description: string, amount: number, overrides: Row = {}) {
  db.recurringExpense.push({
    id, description, defaultAmount: amount, dayOfMonth: 5, type: "EXPENSE", origin: "Cartão Exemplo", categoryId: null, category: null,
    isActive: true, autoGenerate: true, userId: "user-1", spaceId: null, ...overrides,
  });
}

const charge = (recurringExpenseId: string, amount: number, date: Date, overrides: Row = {}) =>
  add({ description: "Cobrança " + recurringExpenseId, amount: -amount, date, isFixed: true, recurringExpenseId, ...overrides });

async function load(): Promise<CommitmentsResponse> {
  const response = await GET();
  expect(response.status).toBe(200);
  const data: CommitmentsResponse = await response.json();
  const cents = (value: number) => Math.round(value * 100);
  for (const month of data.months) {
    expect(cents(month.total)).toBe(cents(month.fixed) + cents(month.subscriptions) + cents(month.installments));
    expect(month.charged).toBeLessThanOrEqual(month.total);
  }
  return data;
}

const monthOf = (data: CommitmentsResponse, month: string) => data.months.find((item) => item.month === month)!;

describe("GET /api/commitments", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
    for (const rows of Object.values(db)) rows.length = 0;
    Object.assign(context, { userId: "user-1", spaceId: null, role: null, error: null });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("sem dados devolve o mês corrente zerado e renda nula", async () => {
    const data = await load();
    expect(data.months).toEqual([{ month: "2026-12", label: "Dez/26", total: 0, fixed: 0, subscriptions: 0, installments: 0, charged: 0 }]);
    expect(data.releaseCurve).toEqual([]);
    expect(data.income).toMatchObject({ monthlyAverage: null, unavailableReason: "NO_INCOME" });
    expect(data.totals.committed).toEqual({ monthly: 0, annual: 0, incomePercentage: null });
  });

  it("separa fixas, assinaturas e parcelas até a última parcela conhecida", async () => {
    addRecurring("aluguel", "Aluguel", 1000);
    addRecurring("netflix", "Netflix", 40);
    addPurchase("a", noon(2026, 6, 10), 20, 100);
    add({ amount: -999 }); // compra comum não é compromisso
    const data = await load();
    expect(data.months).toHaveLength(14);
    expect(data.months.at(-1)).toMatchObject({ month: "2028-01", fixed: 1000, subscriptions: 40, installments: 100, total: 1140 });
    expect(data.fixed.map((item) => item.id)).toEqual(["aluguel"]);
    expect(data.subscriptions.map((item) => item.id)).toEqual(["netflix"]);
    expect(data.fixed[0].classification).toMatchObject({ kind: "fixed", reason: "FIXED_BILL" });
  });

  it("compra na parcela 7 de 12 tem 5 restantes", async () => {
    addPurchase("a", noon(2026, 6, 10), 12, 100);
    const [purchase] = (await load()).installments;
    expect(purchase).toMatchObject({
      id: "a", source: "group", monthlyAmount: 100, currentInstallment: 7, totalInstallments: 12, remainingInstallments: 5,
      remainingAmount: 500, startDate: "2026-06-10", endDate: "2027-05-10", endMonth: "2027-05", isActive: true,
    });
    expect(purchase.parcels).toHaveLength(12);
    expect(purchase.parcels[6]).toMatchObject({ number: 7, status: "charged", transactionId: "t7" });
    expect(purchase.parcels[7]).toMatchObject({ number: 8, status: "recorded" });
  });

  it("parcela avulsa entra, com as próximas projetadas", async () => {
    add({ id: "avulsa", description: "Loja Exemplo - Parcela 7/12", amount: -80, isInstallment: true, currentInstallment: 7, totalInstallments: 12 });
    const data = await load();
    expect(data.installments).toEqual([expect.objectContaining({
      source: "standalone", description: "Loja Exemplo", currentInstallment: 7, remainingInstallments: 5, remainingAmount: 400, startDate: "2026-06-10", endMonth: "2027-05",
    })]);
    expect(data.installments[0].parcels.at(-1)).toMatchObject({ status: "projected", transactionId: null });
    expect(data.months.map((month) => month.installments)).toEqual([80, 80, 80, 80, 80, 80]);
  });

  it("parcela sem número conta no mês em que foi gravada", async () => {
    add({ id: "sem-numero", description: "Loja Exemplo - Parcela", amount: -30, isInstallment: true });
    const data = await load();
    expect(data.months[0].installments).toBe(30);
    expect(data.unlinkedCharges).toEqual([expect.objectContaining({ transactionId: "sem-numero", kind: "installment", month: "2026-12", amount: 30 })]);
  });

  it("três compras com términos diferentes geram a curva de liberação", async () => {
    addPurchase("a", noon(2026, 11, 10), 3, 250); // termina em jan/27
    addPurchase("b", noon(2026, 10, 10), 6, 400); // termina em mar/27
    addPurchase("c", noon(2026, 12, 10), 4, 50.1); // termina em mar/27
    const data = await load();
    expect(data.releaseCurve.map(({ month, released, cumulative }) => [month, released, cumulative])).toEqual([
      ["2027-01", 0, 0], ["2027-02", 250, 250], ["2027-03", 0, 250], ["2027-04", 450.1, 700.1],
    ]);
    expect(data.releaseCurve[1].purchaseIds).toEqual(["a"]);
    expect(data.releaseCurve[3].purchaseIds.sort()).toEqual(["b", "c"]);
    for (const point of data.releaseCurve.slice(0, -1)) {
      expect(data.months[0].installments - monthOf(data, point.month).installments).toBeCloseTo(point.cumulative, 2);
    }
  });

  it("compra que terminou neste mês aparece e libera no mês seguinte", async () => {
    addPurchase("fim", noon(2026, 11, 10), 2, 70);
    addPurchase("antiga", noon(2026, 9, 10), 2, 70);
    const data = await load();
    expect(data.installments).toEqual([expect.objectContaining({ id: "fim", remainingInstallments: 0, isActive: false })]);
    expect(data.releaseCurve).toEqual([{ month: "2027-01", label: "Jan/27", released: 70, cumulative: 70, purchaseIds: ["fim"] }]);
  });

  it.each([29, 30, 31])("compra e recorrente no dia %i não pulam nem repetem mês", async (day) => {
    addPurchase("a", noon(2026, 12, day), 5, 100, {}, 1);
    addRecurring("aluguel", "Aluguel", 10, { dayOfMonth: day });
    const data = await load();
    expect(data.months.map((month) => [month.month, month.installments, month.fixed])).toEqual(
      ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"].map((month) => [month, 100, 10])
    );
    expect(data.installments[0].parcels[2].date).toBe("2027-02-28");
    expect(data.fixed[0].nextChargeDate).toBe("2026-12-" + day);
  });

  it("recorrente já lançada no mês não conta duas vezes", async () => {
    addRecurring("netflix", "Netflix", 40);
    addPurchase("a", noon(2026, 12, 10), 3, 100);
    charge("netflix", 45, noon(2026, 12, 5));
    charge("netflix", 45, noon(2027, 1, 5));
    const data = await load();
    expect(data.months.map((month) => month.subscriptions)).toEqual([45, 45, 45]);
    expect(data.months[0].charged).toBe(145);
    expect(data.subscriptions[0]).toMatchObject({ monthlyAmount: 45, annualAmount: 540, lastChargeDate: "2026-12-05", nextChargeDate: "2027-01-05" });
  });

  it("lançamento fixo sem vínculo não duplica a recorrente correspondente", async () => {
    addRecurring("aluguel", "Aluguel Apartamento", 1000);
    add({ description: "PIX Aluguel", amount: -1000, isFixed: true });
    const data = await load();
    expect(data.months[0].fixed).toBe(1000);
    expect(data.unlinkedCharges).toHaveLength(1);
    expect(data.forecast).toMatchObject({ minimum: 0, maximum: 1000, reviews: [{ recurringId: "aluguel" }] });
    expect(data.fixed[0].lastChargeDate).toBeNull();
  });

  it("lançamento fixo sem recorrente é classificado e só conta no próprio mês", async () => {
    addPurchase("a", noon(2026, 12, 10), 2, 100);
    add({ id: "solta", description: "Spotify", amount: -20, isFixed: true });
    const data = await load();
    expect(data.months.map((month) => month.subscriptions)).toEqual([20, 0]);
    expect(data.unlinkedCharges).toEqual([expect.objectContaining({ transactionId: "solta", kind: "subscription" })]);
  });

  it("lançamento avulso depois da última parcela fica fora das duas listas", async () => {
    add({ description: "Spotify", amount: -20, isFixed: true, date: noon(2027, 1, 5) });
    const data = await load();
    expect(data.months).toHaveLength(1);
    expect(data.unlinkedCharges).toEqual([]);
  });

  it("parcela ligada a recorrente conta só como parcela", async () => {
    addRecurring("curso", "Curso Exemplo", 100);
    add({ description: "Curso Exemplo 2/2", isInstallment: true, currentInstallment: 2, totalInstallments: 2, isFixed: true, recurringExpenseId: "curso" });
    expect((await load()).months[0]).toMatchObject({ installments: 100, fixed: 0, total: 100 });
  });

  it("mantém a parcela futura vinculada só uma vez nas duas listas", async () => {
    addRecurring("curso", "Curso Exemplo", 100);
    add({ description: "Curso Exemplo 2/2", date: noon(2026, 12, 28), isInstallment: true,
      currentInstallment: 2, totalInstallments: 2, isFixed: true, recurringExpenseId: "curso" });
    const data = await load();
    const due = dueThisMonth(data, { year: 2026, month: 12, day: 22 });
    expect(due.items.map(({ amount, status }) => [amount, status])).toEqual([[100, "confirmed"]]);
    expect(monthItems(data, "2026-12", "2026-12-22")).toHaveLength(1);
    expect(due.total).toBe(100);
  });

  it("recorrente inativa e lançamentos excluídos ficam de fora", async () => {
    addRecurring("netflix", "Netflix", 40, { isActive: false });
    addRecurring("aluguel", "Aluguel", 1000);
    charge("aluguel", 700, noon(2026, 12, 5), { deletedAt: new Date() });
    expect((await load()).months[0]).toMatchObject({ fixed: 1000, subscriptions: 0 });
  });

  it("aumento de preço ignora contas de consumo", async () => {
    addRecurring("netflix", "Netflix", 40);
    addRecurring("luz", "Conta de Luz", 100);
    for (const [id, before, after] of [["netflix", 40, 50], ["luz", 100, 180]] as const) {
      charge(id, before, noon(2026, 10, 5));
      charge(id, after, noon(2026, 11, 5));
      charge(id, after, noon(2026, 12, 5));
    }
    charge("netflix", 90, noon(2027, 1, 5)); // valor futuro não é aumento já cobrado
    const data = await load();
    expect(data.priceIncreases).toEqual([{
      recurringId: "netflix", description: "Netflix", kind: "subscription", previousAmount: 40, currentAmount: 50, changedAt: "2026-11-05",
      monthlyDifference: 10, annualDifference: 120, percentage: 25,
    }]);
  });

  it("aponta possível assinatura duplicada", async () => {
    addRecurring("n1", "Netflix", 40);
    addRecurring("n2", "NETFLIX.COM", 55);
    charge("n1", 40, noon(2026, 12, 5));
    charge("n2", 55, noon(2026, 12, 9));
    const { possibleDuplicates } = await load();
    expect(possibleDuplicates).toEqual([expect.objectContaining({ recurringIds: ["n2", "n1"], possibleMonthlySaving: 40 })]);
  });

  it("totais e percentual sobre a renda média dos três meses fechados", async () => {
    addRecurring("aluguel", "Aluguel", 1000);
    addRecurring("netflix", "Netflix", 50);
    addPurchase("a", noon(2026, 12, 10), 3, 200);
    for (const month of [9, 10, 11]) add({ type: "INCOME", description: "Salário", amount: 5000, date: noon(2026, month, 5) });
    add({ type: "INCOME", description: "Salário", amount: 90000, date: noon(2026, 12, 5) });
    add({ type: "INCOME", description: "ESTORNO Loja Exemplo", amount: 500, date: noon(2026, 11, 6) });
    const data = await load();
    expect(data.income).toEqual({ monthlyAverage: 5000, periodStart: "2026-09", periodEnd: "2026-11", monthsConsidered: 3, unavailableReason: null });
    expect(data.totals).toEqual({
      subscriptions: { monthly: 50, annual: 600, incomePercentage: 1 },
      fixed: { monthly: 1000, annual: 12000, incomePercentage: 20 },
      installments: { monthly: 200, annual: 400, incomePercentage: 4 },
      committed: { monthly: 1250, annual: 13000, incomePercentage: 25 },
    });
  });

  it("conta nova divide a renda só pelos meses com histórico", async () => {
    add({ type: "INCOME", description: "Salário", amount: 5000, date: noon(2026, 11, 5) });
    expect((await load()).income).toMatchObject({ monthlyAverage: 5000, periodStart: "2026-11", monthsConsidered: 1 });
  });

  it("financiamento de fatura com compras já contadas sai do total e é informado", async () => {
    add({ amount: -300, date: noon(2026, 11, 5) });
    addPurchase("fatura", noon(2026, 12, 10), 3, 100);
    db.billPayment.push({
      billYear: 2026, billMonth: 11, origin: "Cartão Exemplo", totalBillAmount: 300, amountPaid: 0, amountCarried: 300, interestAmount: 0, paymentType: "FINANCED",
      entryTransactionId: null, carryoverTransactionId: null, linkedTransactionId: null, installmentId: "fatura", installment: { totalInstallments: 3 }, userId: "user-1",
    });
    const data = await load();
    expect(data.months[0].total).toBe(0);
    expect(data.installments).toEqual([]);
    expect(data.excluded).toEqual([expect.objectContaining({ type: "installment", id: "fatura", monthlyAmount: 100, reason: "BILL_ALREADY_COUNTED" })]);
  });

  describe("recorrente cadastrada como fatura", () => {
    const addCard = (name: string, type = "CREDIT_CARD") => db.origin.push({ name, type, userId: "user-1", spaceId: null });

    it("de cartão com compras gravadas sai do total e é informada", async () => {
      addCard("Cartão Exemplo");
      add({ amount: -50 });
      addRecurring("fatura", "Fatura Exemplo", 900, { origin: "Conta Exemplo" });
      addRecurring("aluguel", "Aluguel", 1000);
      const data = await load();
      expect(data.months[0].total).toBe(1000);
      expect(data.fixed.map((item) => item.id)).toEqual(["aluguel"]);
      expect(data.excluded).toEqual([
        expect.objectContaining({ type: "recurring", id: "fatura", monthlyAmount: 900, reason: "BILL_ALREADY_COUNTED" }),
      ]);
    });

    it.each([[true, 0], [false, 2000]])("“Pagamento Fatura” segue a mesma regra, com compras gravadas: %s", async (hasPurchases, total) => {
      addCard("Cartão Exemplo");
      if (hasPurchases) add({ amount: -50 });
      addRecurring("fatura", "Pagamento Fatura Cartão Exemplo", 2000, { origin: "Conta Exemplo" });
      expect((await load()).months[0].total).toBe(total);
    });

    it("com o pagamento já lançado no mês também não soma", async () => {
      addCard("Cartão Exemplo");
      add({ amount: -50 });
      addRecurring("fatura", "Fatura Exemplo", 900, { origin: "Conta Exemplo" });
      charge("fatura", 870, noon(2026, 12, 5), { origin: "Conta Exemplo" });
      add({ description: "Fatura Exemplo", amount: -30, isFixed: true, origin: "Conta Exemplo" });
      const data = await load();
      expect(data.months[0].total).toBe(0);
      expect(data.unlinkedCharges).toEqual([]);
    });

    it.each([
      ["conta de consumo", "Fatura de internet", "Cartão Exemplo", "CREDIT_CARD"],
      ["cartão que a pessoa não tem", "Fatura Outro Banco", "Cartão Exemplo", "CREDIT_CARD"],
      ["origem que não é cartão", "Fatura Exemplo", "Conta Exemplo", "DEBIT"],
    ])("%s continua contando", async (_name, description, origin, type) => {
      addCard(origin, type);
      add({ amount: -50, origin });
      addRecurring("fatura", description, 900);
      const data = await load();
      expect(data.months[0].total).toBe(900);
      expect(data.excluded).toEqual([]);
    });

    it("de cartão sem compras recentes gravadas continua contando", async () => {
      addCard("Cartão Exemplo");
      add({ amount: -50, date: noon(2026, 9, 10) });
      add({ amount: 20, type: "INCOME", description: "ESTORNO Loja Exemplo" });
      addRecurring("fatura", "Fatura Exemplo", 900, { origin: "Conta Exemplo" });
      expect((await load()).months[0].total).toBe(900);
    });
  });

  it("não cruza origens pessoais com espaços do mesmo titular", async () => {
    addRecurring("rent", "Aluguel", 1000, { origin: "Conta", categoryId: "home" });
    add({ description: "Boleto Aluguel", origin: "Conta", categoryId: "home", amount: -1000, spaceId: "space-1" });
    addRecurring("space", "Conta do espaço", 500, { spaceId: "space-1" });
    const data = await load();
    expect(data.fixed.map(({ id }) => id)).toEqual(["rent"]);
    expect(data.forecast).toMatchObject({ minimum: 1000, maximum: 1000, reviews: [] });
  });

  it("bate com o relatório de parcelas", async () => {
    addPurchase("a", noon(2026, 6, 10), 12, 100);
    addPurchase("b", noon(2026, 12, 31), 4, 33.33, {}, 1);
    add({ description: "Avulsa 2/6", amount: -20, isInstallment: true, currentInstallment: 2, totalInstallments: 6 });
    const data = await load();
    const report = await (await installmentsReport()).json();
    expect(data.months.map((month) => month.installments)).toEqual(report.timeline.slice(0, data.months.length).map((month: { total: number }) => month.total));
    expect(data.installments.reduce((sum, item) => sum + item.remainingAmount, 0)).toBeCloseTo(report.summary.totalRemaining, 2);
  });

  it("às 22h de Brasília do último dia ainda é o mês corrente", async () => {
    vi.setSystemTime(new Date("2027-01-01T01:00:00Z"));
    expect((await load()).months[0].month).toBe("2026-12");
  });

  describe("espaço compartilhado", () => {
    const space = { spaceId: "space-1" };
    beforeEach(() => {
      addPurchase("pessoal", noon(2026, 12, 10), 3, 999);
      addRecurring("pessoal", "Aluguel", 999);
      addPurchase("casa", noon(2026, 12, 10), 2, 100, { ...space, userId: "user-2" });
      addRecurring("netflix", "Netflix", 40, { ...space, userId: "user-1" });
      add({ ...space, type: "INCOME", description: "Salário", amount: 1000, date: noon(2026, 11, 5), userId: "user-1" });
      Object.assign(context, { spaceId: "space-1", role: "MEMBER" });
    });

    it.each(["ADMIN", "MEMBER", "LIMITED"] as const)("não usa boleto privado ou pessoal como evidência para %s", async (role) => {
      context.role = role;
      addRecurring("rent", "Aluguel", 800, { ...space, origin: "Conta", categoryId: "home" });
      const before = await load();
      const boleto = { description: "Boleto Aluguel", amount: -800, origin: "Conta", categoryId: "home" };
      add({ ...boleto, ...space, isPrivate: true, userId: "user-2" });
      add({ ...boleto, pluggyLinks: [{ creditKind: null }] });
      add({ ...boleto, ...space, pluggyLinks: [{ creditKind: null }] });
      expect(await load()).toEqual(before);
    });

    it("não completa o histórico de boletos com meses privados, de outro espaço ou da Pluggy", async () => {
      addRecurring("rent", "Aluguel residencial", 700, { ...space, categoryId: "home", origin: "Conta" });
      const boleto = { ...space, description: "Boleto Banco Exemplo", categoryId: "home", amount: -730, origin: "Conta" };
      add(boleto);
      add({ ...boleto, date: noon(2026, 11, 10) });
      add({ ...boleto, date: noon(2026, 10, 10), userId: "user-2", isPrivate: true });
      add({ ...boleto, date: noon(2026, 10, 10), spaceId: "other" });
      add({ ...boleto, date: noon(2026, 10, 10), pluggyLinks: [{ creditKind: null }] });
      expect((await load()).forecast?.reviews).toEqual([]);
      add({ ...boleto, date: noon(2026, 10, 10) });
      expect((await load()).forecast?.reviews).toHaveLength(1);
    });

    it("só usa os dados do espaço, de todos os membros", async () => {
      const data = await load();
      expect(data.months.map((month) => month.total)).toEqual([140, 140]);
      expect(data.installments.map((item) => item.id)).toEqual(["casa"]);
      expect(data.income.monthlyAverage).toBe(1000);
    });

    it("fora do espaço só usa os dados pessoais", async () => {
      Object.assign(context, { spaceId: null, role: null });
      db.transaction.forEach((row) => { if (row.spaceId) row.userId = "user-2"; });
      db.recurringExpense.forEach((row) => { if (row.spaceId) row.userId = "user-2"; });
      expect((await load()).months[0].total).toBe(1998);
    });

    it("acesso limitado vê só o que lançou e não recebe a renda", async () => {
      context.role = "LIMITED";
      const data = await load();
      expect(data.installments).toEqual([]);
      expect(data.months[0]).toMatchObject({ subscriptions: 40, installments: 0 });
      expect(data.income).toEqual({ monthlyAverage: null, periodStart: null, periodEnd: null, monthsConsidered: 0, unavailableReason: "NOT_ALLOWED" });
      expect(data.totals.subscriptions.incomePercentage).toBeNull();
    });

    describe("lançamento privado de outra pessoa", () => {
      const secret = { ...space, userId: "user-2", isPrivate: true };
      /** Parcelas com grupo, parcela avulsa, fixo sem recorrente e recorrente criada a partir de um privado. */
      function addSecrets() {
        addPurchase("segredo", noon(2026, 12, 10), 6, 7000, secret);
        add({ ...secret, description: "Segredo avulso 1/5", amount: -500, isInstallment: true, currentInstallment: 1, totalInstallments: 5 });
        add({ ...secret, description: "Segredo fixo", amount: -300, isFixed: true });
        addRecurring("segredo", "Segredo mensal", 900, { ...space, userId: "user-2" });
        charge("segredo", 900, noon(2026, 12, 5), secret);
      }

      it.each(["ADMIN", "MEMBER", "LIMITED"] as const)("não aparece nem soma para %s", async (role) => {
        context.role = role;
        const before = await load();
        addSecrets();
        expect(await load()).toEqual(before);
      });

      it("continua completo para quem criou", async () => {
        addSecrets();
        context.userId = "user-2";
        const data = await load();
        expect(data.installments.map((item) => item.id)).toEqual(expect.arrayContaining(["casa", "segredo"]));
        expect(data.fixed.map((item) => item.id)).toContain("segredo");
        expect(data.months[0].total).toBe(140 + 7000 + 500 + 300 + 900);
      });
    });

    it("acesso limitado não vê o que outra pessoa lançou em seu nome", async () => {
      context.role = "LIMITED";
      add({ ...space, description: "Fixo de outra pessoa", amount: -300, isFixed: true, userId: "user-1", createdByUserId: "user-2" });
      expect((await load()).months[0].total).toBe(40);
    });
  });

  it.each([["Unauthorized", 401], ["Forbidden", 403]])("%s devolve %i", async (error, status) => {
    context.error = error;
    expect((await GET()).status).toBe(status);
  });
});
