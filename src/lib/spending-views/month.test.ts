import { expect, it } from "vitest";
import { normalizeMerchant } from "@/lib/merchant-normalizer";
import { buildSpendingLedger } from "@/lib/spending";
import { buildAlerts } from "./alerts";
import { buildMonthOverview } from "./month";

const EMPORIO = "EMPORIO EXEMPLO CAMPINAS BRA";
const LOJA = "PAYPAL *LOJA EXEMPLO LOS ANGELES USA";
const category = { categoryId: "c1", category: { name: "Mercado", color: "#000" } };
const tx = (id: string, description: string, amount: number, date: Date) => ({
  id, description, amount, date, type: "EXPENSE", origin: "Cartão", ...category,
});
const day = (month: number, value: number) => new Date(2026, month - 1, value, 12);

it("dá aos estabelecimentos e às duplicidades o nome da descrição original, com a mesma chave", () => {
  const transactions = [tx("a", EMPORIO, -80, day(12, 3)), tx("b", LOJA, -25, day(12, 5)), tx("c", LOJA, -25, day(12, 9))];
  const data = buildMonthOverview(buildSpendingLedger({ transactions }), [], {
    year: 2026, month: 12, now: new Date("2026-12-23T18:00:00Z"),
  });
  const byKey = new Map(data.merchants.map((row) => [row.key, row]));
  expect(byKey.get(normalizeMerchant(EMPORIO))).toMatchObject({ name: normalizeMerchant(EMPORIO), label: "Emporio Exemplo", total: 80 });
  expect(byKey.get(normalizeMerchant(LOJA))).toMatchObject({ name: normalizeMerchant(LOJA), label: "Loja Exemplo", total: 50 });
  expect(data.alerts.find(({ type }) => type === "duplicate")).toMatchObject({
    merchant: normalizeMerchant(LOJA), label: "Loja Exemplo",
  });
  expect(data.totals.expense).toBe(130);
});

it("dá à compra incomum o nome da descrição original", () => {
  const ledger = buildSpendingLedger({
    transactions: [tx("old1", "MERCADO", -10, day(10, 5)), tx("old2", "MERCADO", -10, day(11, 5)), tx("big", EMPORIO, -90, day(12, 5))],
  });
  const expenses = ledger.expenses.filter(({ transaction }) => transaction.date >= day(12, 1));
  const history = ledger.expenses.filter(({ transaction }) => transaction.date < day(12, 1));
  const [alert] = buildAlerts({ expenses, history, budgets: [] });
  expect(alert).toMatchObject({ type: "unusual", merchant: normalizeMerchant(EMPORIO), label: "Emporio Exemplo" });
});

it("tira o marcador de parcela do nome, como na chave", () => {
  const transactions = [{ ...tx("p", "iPhone Exemplo 7/12", -100, day(12, 10)), isInstallment: true, currentInstallment: 7 }];
  const data = buildMonthOverview(buildSpendingLedger({ transactions }), [], {
    year: 2026, month: 12, now: new Date("2026-12-23T18:00:00Z"),
  });
  expect(data.merchants.map(({ label }) => label)).toEqual(["iPhone Exemplo"]);
});
