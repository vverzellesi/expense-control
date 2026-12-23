import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ default: {} }));
vi.mock("@/components/ai/AiQuotaBadge", () => ({ AiQuotaBadge: () => null }));

import ImportPage from "./page";

const CATEGORIES = [
  { id: "mercado", name: "Mercado", color: "#111111" },
  { id: "compras", name: "Compras", color: "#222222" },
  { id: "outros", name: "Outros", color: "#333333" },
];
const RULES = [
  { id: "1", keyword: "MERCADO", categoryId: "mercado" },
  { id: "2", keyword: "MERCADO LIVRE", categoryId: "compras" },
];

beforeEach(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  global.fetch = vi.fn(async (url: string) => {
    const { pathname } = new URL(url, "http://localhost");
    const body: Record<string, unknown> = {
      "/api/categories": CATEGORIES,
      "/api/rules": RULES,
      "/api/transactions/check-duplicates": { duplicates: [], relatedInstallments: [] },
      "/api/transactions/check-recurring-matches": { matches: [], unmatched: [] },
    };
    return { ok: true, status: 200, json: async () => body[pathname] ?? [] };
  }) as unknown as typeof fetch;
});

describe("categoria sugerida na importação de CSV", () => {
  it("usa a regra mais específica, como nos outros caminhos", async () => {
    const { container } = render(<ImportPage />);
    // As origens são a última busca da abertura: depois dela as categorias já estão na tela.
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith("/api/origins"));
    const lines = ["Data,Descricao,Valor", "10/12/2026,MERCADO LIVRE 123,-50", "11/12/2026,MERCADO NORTE,-30", "12/12/2026,PADARIA SOL,-8"];
    const file = new File([lines.join("\n")], "extrato.csv", { type: "text/csv" });
    file.text = async () => lines.join("\n");
    fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [file] } });

    const categoryOf = async (description: string) => {
      // No celular a prévia repete os lançamentos em blocos; aqui vale a linha da tabela.
      const cells = await screen.findAllByText(description);
      return cells.map((cell) => cell.closest("tr")).find(Boolean)!.textContent;
    };
    expect(await categoryOf("MERCADO LIVRE 123")).toContain("Compras");
    expect(await categoryOf("MERCADO NORTE")).toContain("Mercado");
    expect(await categoryOf("PADARIA SOL")).toContain("Outros");
  });
});
