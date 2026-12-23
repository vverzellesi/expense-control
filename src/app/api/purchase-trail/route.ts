import { NextRequest, NextResponse } from "next/server";
import { isInSpace } from "@/lib/space-access";
import { getAuthContext } from "@/lib/auth-utils";
import { loadPurchaseTrail } from "@/lib/card-statements/trail";
import { parseMonth } from "@/lib/spending-views/period";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    if (ctx.spaceId || isInSpace(ctx)) {
      return NextResponse.json({ error: "Disponível apenas no contexto pessoal." }, { status: 403 });
    }
    const { year, month, error } = parseMonth(request.nextUrl.searchParams);
    if (error !== undefined) return NextResponse.json({ error }, { status: 400 });
    const items = await loadPurchaseTrail(ctx, year, month);
    return NextResponse.json(items, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const status = message === "Unauthorized" ? 401 : message === "Forbidden" ? 403 : 500;
    return NextResponse.json({ error: "Não foi possível consultar as compras." }, { status });
  }
}
