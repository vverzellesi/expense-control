import { NextRequest, NextResponse } from "next/server";
import { clearCycle, InvalidCycle, updateCycle, withCycles } from "@/lib/card-cycle-data";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { lockedTransactions } from "@/lib/space-access";
import { Prisma } from "@prisma/client";

const originOwner = (ctx: { userId: string; spaceId: string | null }) =>
  ctx.spaceId ? { spaceId: ctx.spaceId } : { userId: ctx.userId, spaceId: null };

const VALID_ORIGIN_TYPES = ["CREDIT_CARD", "DEBIT", "PIX", "OTHER"];

function validateOriginFields(fields: {
  type?: string;
  creditLimit?: unknown;
  rotativoRateMonth?: unknown;
  parcelamentoRate?: unknown;
  cetAnual?: unknown;
  billingCycleDay?: unknown;
  dueDateDay?: unknown;
}): string | null {
  if (fields.type && !VALID_ORIGIN_TYPES.includes(fields.type)) {
    return `Tipo inválido. Valores aceitos: ${VALID_ORIGIN_TYPES.join(", ")}`;
  }

  const numericFields = [
    { name: "creditLimit", value: fields.creditLimit },
    { name: "rotativoRateMonth", value: fields.rotativoRateMonth },
    { name: "parcelamentoRate", value: fields.parcelamentoRate },
    { name: "cetAnual", value: fields.cetAnual },
  ];

  for (const { name, value } of numericFields) {
    if (value != null && (typeof value !== "number" || isNaN(value))) {
      return `Campo ${name} deve ser um número válido`;
    }
    if (value != null && typeof value === "number" && value < 0) {
      return `Campo ${name} não pode ser negativo`;
    }
  }

  const dayFields = [
    { name: "billingCycleDay", value: fields.billingCycleDay },
    { name: "dueDateDay", value: fields.dueDateDay },
  ];

  for (const { name, value } of dayFields) {
    if (value != null) {
      const num = typeof value === "string" ? Number(value) : value;
      if (typeof num !== "number" || !Number.isInteger(num) || num < 1 || num > 31) {
        return `Campo ${name} deve ser um dia válido (1-31)`;
      }
    }
  }

  return null;
}

export async function GET() {
  try {
    const ctx = await getAuthContext();

    const origins = await prisma.origin.findMany({
      where: originOwner(ctx),
      orderBy: {
        name: "asc",
      },
    });

    return NextResponse.json(await withCycles(ctx, origins));
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching origins:", error);
    return NextResponse.json(
      { error: "Erro ao buscar origens" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthContext();

    const body = await request.json();
    const { name, type, creditLimit, rotativoRateMonth, parcelamentoRate, cetAnual, billingCycleDay, dueDateDay } = body;

    if (!name || typeof name !== "string" || name.trim() === "") {
      return NextResponse.json(
        { error: "Nome é obrigatório" },
        { status: 400 }
      );
    }

    const validationError = validateOriginFields({ type, creditLimit, rotativoRateMonth, parcelamentoRate, cetAnual, billingCycleDay, dueDateDay });
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const trimmedName = name.trim();

    const origin = await prisma.origin.create({
      data: {
        name: trimmedName,
        type: type || "OTHER",
        creditLimit: creditLimit != null ? Number(creditLimit) : null,
        rotativoRateMonth: rotativoRateMonth != null ? Number(rotativoRateMonth) : null,
        parcelamentoRate: parcelamentoRate != null ? Number(parcelamentoRate) : null,
        cetAnual: cetAnual != null ? Number(cetAnual) : null,
        billingCycleDay: billingCycleDay != null ? Number(billingCycleDay) : null,
        dueDateDay: dueDateDay != null ? Number(dueDateDay) : null,
        userId: ctx.spaceId ? null : ctx.userId,
        spaceId: ctx.spaceId,
      },
    });

    return NextResponse.json(origin, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Origem já existe" },
        { status: 400 }
      );
    }
    console.error("Error creating origin:", error);
    return NextResponse.json(
      { error: "Erro ao criar origem" },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const ctx = await getAuthContext();

    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "ID da origem não informado" },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { name, type, creditLimit, rotativoRateMonth, parcelamentoRate, cetAnual, billingCycleDay, dueDateDay } = body;

    if (!name || typeof name !== "string" || name.trim() === "") {
      return NextResponse.json(
        { error: "Nome é obrigatório" },
        { status: 400 }
      );
    }

    const validationError = validateOriginFields({ type, creditLimit, rotativoRateMonth, parcelamentoRate, cetAnual, billingCycleDay, dueDateDay });
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const trimmedName = name.trim();

    const owner = originOwner(ctx);
    return await prisma.$transaction(async (tx) => {
      const current = await tx.origin.findUnique({ where: { id, ...owner } });
      if (!current) return NextResponse.json({ error: "Origem não encontrada" }, { status: 404 });

      const rename = trimmedName !== current.name;
      const where = { origin: current.name, ...owner };
      const locked = lockedTransactions(ctx);
      if (rename && locked && await tx.transaction.count({ where: { ...where, ...locked } })) {
        return forbiddenResponse();
      }
      const { rule, cycleHistory } = await updateCycle(tx, ctx, current, {
        cycleFrom: body.cycleFrom,
        correctCycle: body.correctCycle,
        billingCycleDay: billingCycleDay == null ? billingCycleDay : Number(billingCycleDay),
        dueDateDay: dueDateDay == null ? dueDateDay : Number(dueDateDay),
      });
      const updated = await tx.origin.update({
        where: { id, ...owner },
        data: {
          name: trimmedName, type, creditLimit, rotativoRateMonth, parcelamentoRate, cetAnual,
          ...rule,
        },
      });

      if (rename) {
        const data = { origin: trimmedName };
        await tx.transaction.updateMany({ where, data });
        await tx.installment.updateMany({ where, data });
        await tx.recurringExpense.updateMany({ where, data });
        // Pagamentos não têm spaceId e pertencem apenas à conta pessoal.
        if (!ctx.spaceId) {
          await tx.billPayment.updateMany({ where: { userId: ctx.userId, origin: current.name }, data });
        }
      }

      return NextResponse.json({ ...updated, cycleHistory });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error instanceof InvalidCycle) {
      return NextResponse.json({ error: error.message || "Informe o vencimento inicial (AAAA-MM) ou corrija todo o histórico." }, { status: 400 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ error: "A origem mudou. Recarregue e tente novamente." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Origem já existe" },
        { status: 400 }
      );
    }
    console.error("Error updating origin:", error);
    return NextResponse.json(
      { error: "Erro ao atualizar origem" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await getAuthContext();

    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "ID da origem não informado" },
        { status: 400 }
      );
    }

    // Check if origin exists
    const origin = await prisma.origin.findUnique({
      where: { id, ...originOwner(ctx) },
    });

    if (!origin) {
      return NextResponse.json(
        { error: "Origem não encontrada" },
        { status: 404 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.origin.delete({ where: { id, ...originOwner(ctx) } });
      await clearCycle(tx, ctx, id);
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error deleting origin:", error);
    return NextResponse.json(
      { error: "Erro ao excluir origem" },
      { status: 500 }
    );
  }
}
