import { expect, test } from "@playwright/test";
import { TEST_USER } from "./fixtures/test-user";
import type { CardStatement } from "../../src/lib/card-statements/types";

// A tela de consulta não oferece quitação. A API de pagamentos continua coberta
// separadamente. Estes cenários não enviam pagamentos nem modificam o cadastro.
const statement: CardStatement = {
  source: "bank", status: "paid", dueDate: "2025-06-17", closingDate: null, startDate: null,
  updatedAt: "2025-06-18", paidDate: "2025-06-16", paidCents: 40000, totalCents: 40000,
  balanceCents: 0, differenceCents: 0, excluded: [],
  items: [
    { id: "a", date: "2025-05-27", description: "Mercado", kind: "purchase", cents: 24000 },
    { id: "b", date: "2025-06-02", description: "Posto", kind: "purchase", cents: 16000 },
  ],
};

for (const width of [390, 1280]) {
  test.describe(`Consulta de faturas em ${width}px`, () => {
    test.use({ viewport: { width, height: 860 } });
    test.beforeEach(async ({ page }) => {
      await page.goto("/auth/login");
      await page.fill('input[type="email"]', process.env.E2E_EMAIL ?? TEST_USER.email);
      await page.fill('input[type="password"]', process.env.E2E_PASSWORD ?? TEST_USER.password);
      await page.click('button[type="submit"]');
      await page.waitForURL("**/dashboard**");
    });

    test("mostra a compra no mês de registro e o pagamento no caixa do vencimento", async ({ page }) => {
      const writes: string[] = [];
      page.on("request", req => {
        if (req.method() !== "GET" && /\/api\/(bill|transaction|setting)/.test(req.url())) writes.push(req.method());
      });
      await page.route("**/api/bills/statements?*", route => route.fulfill({
        json: { cards: ["Sol"], origin: "Sol", statement, shared: false, reason: null },
      }));
      await page.goto("/bills?month=6&year=2025&origin=Sol");
      const summary = page.getByRole("region", { name: "Resumo da fatura" });
      await expect(summary).toContainText("Paga");
      await expect(summary).toContainText("400,00");
      await expect(summary).toContainText("0,00");
      await expect(page.getByRole("button", { name: /pagar fatura/i })).toHaveCount(0);
      await page.getByRole("button", { name: /Mercado/ }).click();
      await expect(page.getByRole("link", { name: /maio/i })).toHaveAttribute("href", "/dashboard?month=5&year=2025");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.keyboard.press("Escape");
      await page.getByRole("link", { name: /Ver débito/ }).click();
      await expect(page).toHaveURL(/\/caixa\?month=6&year=2025/);
      await page.getByRole("navigation", { name: "Visões financeiras" }).getByText("Mês calendário").click();
      await expect(page).toHaveURL(/\/dashboard\?month=6&year=2025/);
      expect(writes).toEqual([]);
    });

    test("separa pagamento parcial, diferenças e falta de documento", async ({ page }) => {
      await page.route("**/api/bills/statements?*", route => {
        const missing = new URL(route.request().url()).searchParams.get("origin") === "Lua";
        return route.fulfill({ json: {
          cards: ["Sol", "Lua"], origin: missing ? "Lua" : "Sol", shared: false, reason: missing ? "missing" : null,
          statement: missing ? null : { ...statement, status: "partial", paidCents: 30000, totalCents: 40500,
            balanceCents: 10500, differenceCents: 500 },
        } });
      });
      await page.goto("/bills?month=6&year=2025&origin=Sol");
      await expect(page.getByText("Parcialmente paga")).toBeVisible();
      await expect(page.getByRole("region", { name: "Resumo da fatura" })).toContainText("105,00");
      await expect(page.getByRole("region", { name: "Raio-X da fatura" }).getByText("Sem detalhe", { exact: true })).toBeVisible();
      await page.getByRole("combobox", { name: "Cartão" }).click();
      await page.getByRole("option", { name: "Lua" }).click();
      await expect(page.getByText("Sem documento")).toBeVisible();
      await expect(page.getByText("Parcialmente paga")).toHaveCount(0);
      await expect(page.getByText("Abrir PDF neste dispositivo")).toBeVisible();
    });
  });
}
