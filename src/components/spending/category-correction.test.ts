import { afterEach, describe, expect, it, vi } from "vitest";
import { applyCorrection, planRule, ruleKeyword, type SavedRule } from "./category-correction";

const rule = (id: string, keyword: string, categoryId: string): SavedRule => ({ id, keyword, categoryId });

describe("ruleKeyword", () => {
  it("usa o nome do estabelecimento que aparece na descrição", () => {
    expect(ruleKeyword("PAG*Mercado Aurora - Parcela 2/3")).toBe("MERCADO AURORA");
    expect(ruleKeyword("ESTORNO DE COMPRA Loja Norte", true)).toBe("LOJA NORTE");
  });

  it("não sugere regra curta demais ou que não casaria com a descrição", () => {
    expect(ruleKeyword("99")).toBeNull();
    expect(ruleKeyword("LOJA PARC 1/3 CENTRO")).toBeNull();
  });
});

describe("planRule", () => {
  it("cria quando nenhuma regra casa", () => {
    expect(planRule("MERCADO AURORA", "a", [rule("1", "FARMACIA", "b")])).toEqual({
      keyword: "MERCADO AURORA", create: true, replaces: [],
    });
  });

  it("não duplica quando a regra atual já leva à categoria", () => {
    expect(planRule("MERCADO AURORA", "a", [rule("1", "MERCADO", "a")]).create).toBe(false);
  });

  it("substitui a regra do mesmo texto", () => {
    const old = rule("1", "Mercado Aurora", "b");
    expect(planRule("MERCADO AURORA", "a", [old])).toMatchObject({ create: true, replaces: [old] });
  });

  it("cria a regra mais específica mesmo com uma mais ampla e mais antiga", () => {
    const broad = rule("1", "MERCADO", "b");
    expect(planRule("MERCADO AURORA", "a", [rule("2", "AURORA", "a"), broad])).toMatchObject({ create: true, replaces: [] });
  });

  it("não cria quando a regra mais longa que casa já leva à categoria", () => {
    const rules = [rule("1", "MERCADO", "b"), rule("2", "MERCADO AUR", "a")];
    expect(planRule("MERCADO AURORA", "a", rules).create).toBe(false);
  });

  it("no empate de tamanho vale a mais antiga, mesmo que a lista venha em outra ordem", () => {
    expect(planRule("NORTE AZUL1", "a", [rule("2", "AZUL1", "a"), rule("1", "NORTE", "b")]).create).toBe(true);
  });
});

describe("applyCorrection", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const transaction = {
    id: "t1", description: "Loja Norte 2/3", amount: -50, date: "2026-12-10T15:00:00.000Z", type: "EXPENSE",
    origin: "Cartão", categoryId: "b", categoryTagId: "tag", isFixed: true, tags: '["casa"]', isInstallment: true,
    currentInstallment: 2, totalInstallments: 3, isPrivate: true,
  };
  function mockFetch(fails: (method: string, url: string) => boolean = () => false) {
    const calls: [string, string, Record<string, unknown> | undefined][] = [];
    global.fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      calls.push([method, url, init.body ? JSON.parse(String(init.body)) : undefined]);
      return { ok: !fails(method, url), status: 500, json: async () => transaction };
    }) as unknown as typeof fetch;
    return calls;
  }

  it("troca só a categoria e preserva os outros campos", async () => {
    const calls = mockFetch();
    expect(await applyCorrection([{ id: "t1" }], "a", null)).toEqual({ updated: 1, failed: 0, ruleSaved: null });
    expect(calls).toHaveLength(2);
    const { id: _id, ...rest } = transaction;
    expect(calls[1]).toEqual(["PUT", "/api/transactions/t1", { ...rest, date: "2026-12-10", categoryId: "a" }]);
  });

  it("usa o dia informado pela API, sem depender do fuso do navegador", async () => {
    const calls = mockFetch();
    await applyCorrection([{ id: "t1", date: "2026-12-11" }], "a", null);
    expect(calls[1][2]).toMatchObject({ date: "2026-12-11" });
  });

  it("cria a regra antes de excluir a que ela substitui", async () => {
    const calls = mockFetch();
    await applyCorrection([], "a", planRule("LOJA NORTE", "a", [rule("9", "LOJA NORTE", "b")]));
    expect(calls.map(([method, url]) => `${method} ${url}`)).toEqual(["POST /api/rules", "DELETE /api/rules?id=9"]);
  });

  it("segue com os demais e informa o que falhou", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const calls = mockFetch((method, url) => method === "PUT" && url.endsWith("t1") || method === "POST");
    const plan = planRule("LOJA NORTE", "a", [rule("9", "LOJA NORTE", "b")]);
    expect(await applyCorrection([{ id: "t1" }, { id: "t2" }], "a", plan)).toEqual({ updated: 1, failed: 1, ruleSaved: false });
    expect(calls.some(([method]) => method === "DELETE")).toBe(false);
  });
});
