import type { Prisma } from "@prisma/client";
import type { AuthContext } from "@/lib/auth-utils";

/**
 * O que cada pessoa vê e altera em um espaço compartilhado. As regras de cada papel ficam em
 * SpacePermissions (src/lib/space-context.ts). O lançamento privado só aparece para quem o
 * criou, em qualquer papel. Fora de um espaço não há restrição.
 */
export type AccessContext = Pick<AuthContext, "userId" | "ownerFilter"> & Partial<Pick<AuthContext, "permissions">>;

/** true quando o papel só permite ver os próprios lançamentos. */
export const seesOnlyOwn = (ctx: AccessContext) => !(ctx.permissions?.canViewAllTransactions() ?? true);
export const canViewIncomes = (ctx: AccessContext) => ctx.permissions?.canViewIncomes() ?? true;
export const canViewBudgets = (ctx: AccessContext) => ctx.permissions?.canViewBudgets() ?? true;
export const canViewInvestments = (ctx: AccessContext) => ctx.permissions?.canViewInvestments() ?? true;

export const isInSpace = (ctx: AccessContext) => "spaceId" in ctx.ownerFilter && ctx.ownerFilter.spaceId != null;

/** Tira os lançamentos privados de outras pessoas. Privado sem autor gravado continua visível. */
export function withoutOthersPrivate(ctx: AccessContext): Prisma.TransactionWhereInput {
  if (!isInSpace(ctx)) return {};
  return { OR: [{ isPrivate: false }, { createdByUserId: null }, { createdByUserId: ctx.userId }] };
}

/** Condição de visibilidade, para combinar com um filtro de lançamentos já ligado ao registro pai. */
export function visibleTransactionsOnly(ctx: AccessContext): Prisma.TransactionWhereInput {
  return seesOnlyOwn(ctx) ? { createdByUserId: ctx.userId } : withoutOthersPrivate(ctx);
}

/** A mesma regra de visibleTransactionsOnly, para um lançamento já carregado. */
export function canSeeTransaction(
  ctx: AccessContext,
  transaction: { createdByUserId: string | null; isPrivate: boolean }
): boolean {
  if (transaction.createdByUserId === ctx.userId) return true;
  if (seesOnlyOwn(ctx)) return false;
  return !isInSpace(ctx) || !transaction.isPrivate || transaction.createdByUserId === null;
}

/** Só quem criou o lançamento muda a marca de privado em um espaço. */
export function canChangePrivacy(ctx: AccessContext, transaction: { createdByUserId: string | null }): boolean {
  return !isInSpace(ctx) || transaction.createdByUserId === ctx.userId;
}

/** Filtro de Transaction. */
export function visibleTransactions(ctx: AccessContext) {
  return { ...ctx.ownerFilter, ...visibleTransactionsOnly(ctx) };
}

/** Filtro de Installment: some a compra que só tem lançamentos escondidos. */
export function visibleInstallments(ctx: AccessContext): Prisma.InstallmentWhereInput {
  const hasVisible = { transactions: { some: visibleTransactionsOnly(ctx) } };
  if (seesOnlyOwn(ctx)) return { ...ctx.ownerFilter, ...hasVisible };
  if (!isInSpace(ctx)) return { ...ctx.ownerFilter };
  return { ...ctx.ownerFilter, OR: [hasVisible, { transactions: { none: {} } }] };
}

/**
 * Filtro de RecurringExpense, que guarda o autor em userId. Para as outras pessoas, some a
 * recorrente que só tem lançamentos privados, porque ela repete a descrição e o valor deles.
 */
export function visibleRecurring(ctx: AccessContext): Prisma.RecurringExpenseWhereInput {
  if (seesOnlyOwn(ctx)) return { ...ctx.ownerFilter, userId: ctx.userId };
  if (!isInSpace(ctx)) return { ...ctx.ownerFilter };
  return {
    ...ctx.ownerFilter,
    OR: [{ userId: ctx.userId }, { transactions: { some: visibleTransactionsOnly(ctx) } }, { transactions: { none: {} } }],
  };
}

/**
 * Condição dos lançamentos que o papel não permite alterar, inclusive os sem autor. null
 * quando o papel não tem restrição.
 */
export function lockedTransactions(ctx: AccessContext) {
  return seesOnlyOwn(ctx) ? { OR: [{ createdByUserId: null }, { createdByUserId: { not: ctx.userId } }] } : null;
}

/** Filtro de Installment para escrita: cancelar ou excluir alcança todas as parcelas da compra. */
export function editableInstallments(ctx: AccessContext): Prisma.InstallmentWhereInput {
  const locked = lockedTransactions(ctx);
  if (locked) return { ...ctx.ownerFilter, transactions: { some: visibleTransactionsOnly(ctx), none: locked } };
  if (!isInSpace(ctx)) return { ...ctx.ownerFilter };
  // "not" não traz os sem autor, que continuam visíveis.
  return { ...ctx.ownerFilter, transactions: { none: { isPrivate: true, createdByUserId: { not: ctx.userId } } } };
}

/** Lança "Forbidden", que os endpoints respondem com 403. */
export function requireInvestmentAccess(ctx: AccessContext): void {
  if (!canViewInvestments(ctx)) throw new Error("Forbidden");
}
