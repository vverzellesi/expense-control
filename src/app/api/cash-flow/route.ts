import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { cashPeriod } from "@/lib/cash-flow";
import { loadCashFlow } from "@/lib/cash-flow-data";
import { parseMonth } from "@/lib/spending-views/period";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const params = request.nextUrl.searchParams;
    const now = new Date();
    const { month, year, error } = parseMonth(params, now);
    if (error !== undefined || params.getAll("month").length > 1 || params.getAll("year").length > 1) {
      return NextResponse.json({ error: error ?? "Informe um único mês e ano." }, { status: 400 });
    }
    const data = await loadCashFlow(ctx, cashPeriod(year, month, now));
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const accessError = error instanceof Error && ["Unauthorized", "Forbidden"].includes(error.message);
    return handleApiError(accessError ? error : new Error("Falha na leitura"), "consultar o fluxo de caixa");
  }
}
