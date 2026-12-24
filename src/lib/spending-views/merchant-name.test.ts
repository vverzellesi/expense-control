import { describe, expect, it } from "vitest";
import type { SpendingEntry } from "@/lib/spending";
import { getMonthBoundaries } from "@/lib/date-utils";
import { buildExplore } from "./explore";
import { buildMonthOverview } from "./month";
import { displayNames, merchantKey, merchantName, merchantNames } from "./merchant-name";

const entry = (id: string, description: string, amount: number, day = 10, month = 12): SpendingEntry => ({
  transaction: {
    id, description, amount: -amount, date: new Date(2026, month - 1, day, 12), type: "EXPENSE", origin: "Conta",
    categoryId: "saude", category: { name: "Saúde", color: "#000000" },
  },
  amount,
  segment: "current",
  isRefund: false,
});

describe("nome do estabelecimento", () => {
  it("tira o prefixo de pagamento: interessa quem recebeu", () => {
    expect(merchantName("Pagamento Boleto CLINICA EXEMPLO LTDA")).toBe("Clinica Exemplo Ltda");
    expect(merchantName("Pagamento de boleto Escola Aurora")).toBe("Escola Aurora");
    expect(merchantName("Pix enviado para MARIA EXEMPLO")).toBe("Maria Exemplo");
    expect(merchantName("Pix recebido de Loja Aurora")).toBe("Loja Aurora");
    expect(merchantName("PADARIA AURORA 3/10")).toBe("Padaria Aurora");
  });

  it("usa a descrição do maior lançamento, com precedência da primeira lista", () => {
    const names = merchantNames([entry("a", "SulAmérica Saúde", 300)], [entry("b", "SULAMERICA SAUDE", 900, 10, 11)]);
    expect(names.get(merchantKey(entry("x", "SulAmérica Saúde", 1)))).toBe("SulAmérica Saúde");
  });
});

describe("o mesmo nome em todas as telas", () => {
  const now = new Date(2026, 11, 23, 15);
  const entries = [entry("a", "SulAmérica Saúde S.A.", 300), entry("b", "SULAMERICA SAUDE S.A.", 100, 12), entry("c", "SULAMERICA SAUDE S.A.", 200, 10, 11)];
  const expenses = { expenses: entries, incomes: null, billEvents: null };

  it("Visão do mês, Explorar e a trilha do estabelecimento dizem o mesmo", () => {
    const month = buildMonthOverview(expenses, [], { year: 2026, month: 12, now });
    const options = { now, period: getMonthBoundaries(2026, 12), seriesMonths: 0, filters: { categoryId: null, merchant: null, origins: [] } };
    const list = buildExplore(entries, { ...options, level: "merchant" });
    const [row] = list.rows as Array<{ key: string; label: string }>;
    const detail = buildExplore(entries, { ...options, level: "transaction", filters: { ...options.filters, merchant: row.key } });
    expect(month.merchants[0].label).toBe("SulAmérica Saúde S.A.");
    expect(row.label).toBe(month.merchants[0].label);
    expect(detail.merchantName).toBe(month.merchants[0].label);
    expect((detail.rows as Array<{ merchantName: string }>).every(({ merchantName: name }) => name === row.label)).toBe(true);
    // A chave continua a mesma de antes.
    expect(row.key).toBe(merchantKey(entries[0]));
  });
});

describe("nomes que continuam diferentes depois do corte", () => {
  it("nome igual leva o texto original e nome longo com o mesmo começo mostra o fim", () => {
    const [same1, same2, long1, long2, short] = displayNames(
      [
        { label: "Loja X", original: "paypal loja x" },
        { label: "Loja X", original: "loja x" },
        { label: "Unimed Seguros Saude Planos Odonto", original: "a" },
        { label: "Unimed Seguros Saude Planos Medico", original: "b" },
        { label: "Padaria", original: "padaria" },
      ],
      24
    );
    expect(same1).toEqual({ shown: "Loja X", full: "Loja X", original: "paypal loja x" });
    expect(same2.original).toBe("loja x");
    expect(long1.shown).not.toBe(long2.shown);
    expect(long1.shown.length).toBeLessThanOrEqual(24);
    expect(long1.shown.endsWith("Odonto")).toBe(true);
    expect(long1.full).toBe("Unimed Seguros Saude Planos Odonto");
    expect(short).toEqual({ shown: "Padaria", full: "Padaria" });
  });
});
