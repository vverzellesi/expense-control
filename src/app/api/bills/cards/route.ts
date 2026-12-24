import { NextResponse } from "next/server";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { loadCardLines } from "@/lib/card-statements/data";

// Sem parâmetros na consulta, a rota não pode ser gerada no build.
export const dynamic = "force-dynamic";

/** Cartões na ordem de uso, com a fatura aberta de cada um. */
export async function GET() {
  try {
    const ctx = await getAuthContext();
    const cards = await loadCardLines(ctx);
    return NextResponse.json({ cards }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const authError = error instanceof Error && ["Unauthorized", "Forbidden"].includes(error.message);
    return handleApiError(authError ? error : new Error("Falha na leitura"), "consultar cartões");
  }
}
