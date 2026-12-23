export type TransferDirection = "IN" | "OUT";

interface AmountInput {
  type: string;
  /** O formulário envia sem sinal. */
  amount: number;
  /** Só vale em transferência. */
  transferDirection?: unknown;
}

/**
 * Valor com o sinal que vai para o banco. Gasto sai e receita entra. Transferência segue o
 * sentido informado. Sem ele, um lançamento existente mantém o seu e um novo sai da conta.
 */
export function signedAmount({ type, amount, transferDirection }: AmountInput, savedAmount?: number): number {
  const value = Math.abs(amount);
  if (type === "EXPENSE") return -value;
  if (type !== "TRANSFER") return value;
  if (transferDirection === "IN") return value;
  if (transferDirection === "OUT") return -value;
  return amount < 0 || savedAmount === undefined || savedAmount < 0 ? -value : value;
}
