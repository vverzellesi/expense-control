// @vitest-environment node
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { getAuthContext } from "@/lib/auth-utils";
import { loadCashFlow } from "@/lib/cash-flow-data";
import { GET } from "./route";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: {} }));
vi.mock("@/lib/auth-utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-utils")>()),
  getAuthContext: vi.fn(),
}));
vi.mock("@/lib/cash-flow-data", () => ({ loadCashFlow: vi.fn() }));

const request = (query: string) => GET(new NextRequest("http://localhost/api/cash-flow?" + query));

it.each(["month=13&year=2026", "year=2026", "month=2&year=99999", "month=2&month=1&year=2026"])(
  "rejeita período inválido %s",
  async (query) => {
    expect((await request(query)).status).toBe(400);
    expect(loadCashFlow).not.toHaveBeenCalled();
  }
);

it.each([
  ["Unauthorized", 401],
  ["Forbidden", 403],
] as const)("respeita %s", async (message, status) => {
  vi.mocked(getAuthContext).mockRejectedValueOnce(new Error(message));
  expect((await request("month=1&year=2026")).status).toBe(status);
  expect(loadCashFlow).not.toHaveBeenCalled();
});

it("preserva o erro 500 sem registrar detalhes financeiros do banco", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    vi.mocked(loadCashFlow).mockRejectedValueOnce(new Error("descrição sigilosa"));
    const response = await request("month=1&year=2026");
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("sigilosa");
    expect(log.mock.calls.flat().map(String).join(" ")).not.toContain("sigilosa");
  } finally {
    log.mockRestore();
  }
});
