import { NextResponse } from "next/server";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { loadCommitments } from "@/lib/commitments/data";

export const dynamic = "force-dynamic";

/** O que já está comprometido nos próximos meses. Contrato em src/lib/commitments/types.ts. */
export async function GET() {
  try {
    return NextResponse.json(await loadCommitments(await getAuthContext()));
  } catch (error) {
    return handleApiError(error, "buscar compromissos");
  }
}
