import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { visibleTransactionsOnly } from "@/lib/space-access";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthContext();

    const { id } = await params;
    const category = await prisma.category.findUnique({
      where: { id, ...ctx.ownerFilter },
      include: {
        _count: {
          select: { transactions: { where: visibleTransactionsOnly(ctx) } },
        },
      },
    });

    if (!category) {
      return NextResponse.json(
        { error: "Categoria não encontrada" },
        { status: 404 }
      );
    }

    return NextResponse.json(category);
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching category:", error);
    return NextResponse.json(
      { error: "Erro ao buscar categoria" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthContext();

    const { id } = await params;
    const body = await request.json();
    const { name, color, icon, flexibilityType } = body;

    const VALID_FLEXIBILITY = ['ESSENTIAL', 'NEGOTIABLE', 'VARIABLE', null];
    if (flexibilityType !== undefined && flexibilityType !== null && !VALID_FLEXIBILITY.includes(flexibilityType)) {
      return NextResponse.json({ error: "Tipo de flexibilidade inválido" }, { status: 400 });
    }

    const category = await prisma.category.update({
      where: { id, ...ctx.ownerFilter },
      data: {
        name,
        color,
        icon,
        flexibilityType: flexibilityType !== undefined ? flexibilityType : undefined,
      },
    });

    return NextResponse.json(category);
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error updating category:", error);
    return NextResponse.json(
      { error: "Erro ao atualizar categoria" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthContext();

    const { id } = await params;

    // Check if category has transactions
    const category = await prisma.category.findUnique({
      where: { id, ...ctx.ownerFilter },
      include: {
        _count: {
          select: { transactions: true },
        },
      },
    });

    if (!category) {
      return NextResponse.json(
        { error: "Categoria não encontrada" },
        { status: 404 }
      );
    }

    if (category._count.transactions > 0) {
      return NextResponse.json(
        { error: "Não é possível excluir categoria com transações vinculadas" },
        { status: 400 }
      );
    }

    await prisma.category.delete({
      where: { id, ...ctx.ownerFilter },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error deleting category:", error);
    return NextResponse.json(
      { error: "Erro ao excluir categoria" },
      { status: 500 }
    );
  }
}
