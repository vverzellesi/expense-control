import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/merchant-display", () => ({
  merchantLabel: (description: string) => (description === "PAG*JOSEDASILVA" ? "José da Silva" : description),
}));

import { normalizeSearch, searchMatcher } from "./transaction-search";

describe("busca de lançamentos", () => {
  it("ignora acentos, maiúsculas e espaços repetidos", () => {
    expect(normalizeSearch("  Café   AÇAÍ ")).toBe("cafe acai");
    const matches = searchMatcher("cafe");
    expect(matches("CAFÉ AURORA SAO PAULO BR")).toBe(true);
    expect(matches("Padaria")).toBe(false);
  });

  it("casa também com o nome legível", () => {
    expect(searchMatcher("jose da")("PAG*JOSEDASILVA")).toBe(true);
    expect(searchMatcher("jose da")("PAG*MARIA")).toBe(false);
  });

  it("termo vazio casa com tudo", () => {
    expect(searchMatcher("  ")("qualquer coisa")).toBe(true);
  });
});
