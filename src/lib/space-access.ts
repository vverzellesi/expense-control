import type { AuthContext } from "@/lib/auth-utils";

/**
 * Permissões do espaço compartilhado aplicadas às consultas. As regras de cada papel ficam
 * em SpacePermissions (src/lib/space-context.ts). Fora de um espaço não há restrição.
 */
export type AccessContext = Pick<AuthContext, "userId" | "ownerFilter"> & Partial<Pick<AuthContext, "permissions">>;

/** true quando o papel só permite ver os próprios lançamentos. */
export const seesOnlyOwn = (ctx: AccessContext) => !(ctx.permissions?.canViewAllTransactions() ?? true);
export const canViewIncomes = (ctx: AccessContext) => ctx.permissions?.canViewIncomes() ?? true;
export const canViewBudgets = (ctx: AccessContext) => ctx.permissions?.canViewBudgets() ?? true;
export const canViewInvestments = (ctx: AccessContext) => ctx.permissions?.canViewInvestments() ?? true;

/** Restrição de autoria, para combinar com um filtro de lançamentos já ligado ao registro pai. */
export function ownTransactionsOnly(ctx: AccessContext): { createdByUserId?: string } {
  return seesOnlyOwn(ctx) ? { createdByUserId: ctx.userId } : {};
}

/** Filtro de Transaction. */
export function visibleTransactions(ctx: AccessContext) {
  return { ...ctx.ownerFilter, ...ownTransactionsOnly(ctx) };
}

/** Filtro de Installment: compras com algum lançamento visível. */
export function visibleInstallments(ctx: AccessContext) {
  return { ...ctx.ownerFilter, ...(seesOnlyOwn(ctx) && { transactions: { some: ownTransactionsOnly(ctx) } }) };
}

/** Filtro de RecurringExpense, que guarda o autor em userId. */
export function visibleRecurring(ctx: AccessContext) {
  return { ...ctx.ownerFilter, ...(seesOnlyOwn(ctx) && { userId: ctx.userId }) };
}

/**
 * Condição dos lançamentos que a pessoa não pode alterar, inclusive os sem autor. null
 * quando o papel não tem restrição.
 */
export function lockedTransactions(ctx: AccessContext) {
  return seesOnlyOwn(ctx) ? { OR: [{ createdByUserId: null }, { createdByUserId: { not: ctx.userId } }] } : null;
}

/** Filtro de Installment para escrita: cancelar ou excluir alcança todas as parcelas da compra. */
export function editableInstallments(ctx: AccessContext) {
  const locked = lockedTransactions(ctx);
  return { ...ctx.ownerFilter, ...(locked && { transactions: { some: ownTransactionsOnly(ctx), none: locked } }) };
}

/** Lança "Forbidden", que os endpoints respondem com 403. */
export function requireInvestmentAccess(ctx: AccessContext): void {
  if (!canViewInvestments(ctx)) throw new Error("Forbidden");
}
