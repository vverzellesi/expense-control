import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { loadStatements } from "@/lib/card-statements/data";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const params = request.nextUrl.searchParams;
    const month = params.get("month");
    const year = params.get("year");
    const origin = params.get("origin");
    // Sem mês e ano, a consulta devolve a fatura aberta e informa o período em "period".
    const current = month === null && year === null;
    if ((!current && (!/^(0?[1-9]|1[0-2])$/.test(month ?? "") || !/^\d{4}$/.test(year ?? "") || Number(year) < 1900)) ||
        (origin !== null && !origin.trim()) || ["month", "year", "origin"].some(k => params.getAll(k).length > 1)) {
      return NextResponse.json({ error: "Informe um cartão e um período válidos." }, { status: 400 });
    }
    const data = await loadStatements(ctx, current ? null : Number(year), current ? null : Number(month), origin);
    if (!data) return NextResponse.json({ error: "Cartão indisponível." }, { status: 404 });
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const authError = error instanceof Error && ["Unauthorized", "Forbidden"].includes(error.message);
    return handleApiError(authError ? error : new Error("Falha na leitura"), "consultar faturas");
  }
}
