import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/purchase-trail/route";
import { getAuthContext } from "@/lib/auth-utils";
import { loadPurchaseTrail } from "@/lib/card-statements/trail";

vi.mock("@/lib/card-statements/trail", () => ({ loadPurchaseTrail: vi.fn() }));
const ctx = { userId: "owner", spaceId: null, permissions: null, ownerFilter: { userId: "owner" } };
const request = (m = 11) => new NextRequest("http://localhost/api/purchase-trail?month=" + m + "&year=2026");

describe("Compras por fatura", () => {
  beforeEach(() => vi.mocked(getAuthContext).mockResolvedValue(ctx));

  it("consulta o período apenas no contexto pessoal e proíbe cache compartilhado", async () => {
    vi.mocked(loadPurchaseTrail).mockResolvedValue([]);
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(loadPurchaseTrail).toHaveBeenCalledWith(ctx, 2026, 11);
  });

  it("não lê vínculos pessoais em espaços, nem aceita mês inválido", async () => {
    expect((await GET(request(13))).status).toBe(400);
    vi.mocked(getAuthContext).mockResolvedValue({ ...ctx, spaceId: "s", ownerFilter: { spaceId: "s" } });
    expect((await GET(request())).status).toBe(403);
    expect(loadPurchaseTrail).not.toHaveBeenCalled();
  });

  it("não envia erros da fonte ao cliente", async () => {
    vi.mocked(loadPurchaseTrail).mockRejectedValue(new Error("erro privado"));
    const res = await GET(request());
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("privado");
  });
});
