import type { Classification, RecurringKind } from "./classification";
import type { DuplicateSubscription, PriceChange } from "./price-history";
import type { FutureAmountMethod } from "./recurring-amount";

/**
 * Resposta de GET /api/commitments. Valores em reais, positivos. Datas AAAA-MM-DD e meses
 * AAAA-MM. Todas as listas de meses começam no mês corrente em Brasília.
 */
export interface CommitmentsResponse {
  currentMonth: string;
  forecast?: CommitmentForecast;
  /** Do mês corrente até o da última parcela conhecida. */
  months: CommitmentMonth[];
  installments: InstallmentCommitment[];
  /** Do mês seguinte até o primeiro sem parcelas. Vazia quando não há parcelas. */
  releaseCurve: ReleasePoint[];
  subscriptions: RecurringCommitment[];
  fixed: RecurringCommitment[];
  /** Lançamentos fixos ou parcelados sem cadastro. Contam só no próprio mês. */
  unlinkedCharges: UnlinkedCharge[];
  priceIncreases: PriceIncrease[];
  possibleDuplicates: DuplicateSubscription[];
  totals: Record<"subscriptions" | "fixed" | "installments" | "committed", CommitmentTotal>;
  income: CommitmentIncome;
  excluded: ExcludedCommitment[];
}

export interface ForecastReviewItem {
  recurringId: string;
  recordedDate: string;
  recordedAmount: number;
  method: "boleto" | "fixed";
  amount: number;
  reason: string;
}

export interface CommitmentForecast {
  asOf: string;
  /** Consumo adicional no mês corrente, sem e com as hipóteses em revisão. */
  minimum: number;
  maximum: number;
  reviews: ForecastReviewItem[];
  /** Pagamentos previstos, separados do consumo das compras. */
  cashBills: Array<{ card: string; date: string; amount: number; confirmed?: boolean }>;
}

export interface CommitmentMonth {
  month: string;
  label: string;
  /** fixed + subscriptions + installments. */
  total: number;
  fixed: number;
  subscriptions: number;
  installments: number;
  /** Parte do total com data até hoje. */
  charged: number;
}

export type ChargeStatus =
  /** Data até hoje. */
  | "charged"
  /** Gravada, com data futura. */
  | "recorded"
  /** Ainda não gravada: calculada. */
  | "projected";

export interface InstallmentCommitment {
  /** Id do Installment ou, na avulsa, de uma das suas transações. */
  id: string;
  source: "group" | "standalone";
  description: string;
  origin: string;
  categoryName: string | null;
  categoryColor: string | null;
  /** Próxima parcela ou, se não resta nenhuma, a última. */
  monthlyAmount: number;
  /** Última parcela com data até hoje. Zero quando a compra ainda não começou. */
  currentInstallment: number;
  totalInstallments: number;
  remainingInstallments: number;
  remainingAmount: number;
  startDate: string;
  endDate: string;
  endMonth: string;
  /** false quando a última parcela já foi cobrada neste mês. */
  isActive: boolean;
  parcels: Array<{ number: number; date: string; amount: number; status: ChargeStatus; transactionId: string | null }>;
}

export interface ReleasePoint {
  /** Primeiro mês sem as compras que terminaram no mês anterior. */
  month: string;
  label: string;
  released: number;
  cumulative: number;
  purchaseIds: string[];
}

export interface RecurringCommitment {
  id: string;
  description: string;
  origin: string;
  categoryName: string | null;
  categoryColor: string | null;
  dayOfMonth: number;
  /** Última cobrança até hoje ou, sem cobrança em 12 meses, o valor do cadastro. */
  monthlyAmount: number;
  /** Valor nos meses seguintes ao corrente (recurring-amount.ts). */
  futureAmount: number;
  futureMethod: FutureAmountMethod;
  annualAmount: number;
  lastChargeDate: string | null;
  /** Lançamentos vinculados a partir do mês corrente, com indicação dos já listados como parcelas. */
  charges?: Array<{ date: string; amount: number; isInstallment?: boolean }>;
  /** Pode estar no passado: recorrente deste mês que ainda não foi lançada. */
  nextChargeDate: string;
  classification: Classification;
}

export interface UnlinkedCharge {
  transactionId: string;
  description: string;
  kind: RecurringKind | "installment";
  month: string;
  date: string;
  amount: number;
}

export interface PriceIncrease extends Omit<PriceChange, "changedAt"> {
  recurringId: string;
  description: string;
  kind: RecurringKind;
  changedAt: string;
}

export interface CommitmentTotal {
  /** Recorrentes pelo valor atual. Parcelas pelo mês seguinte. */
  monthly: number;
  /** Recorrentes vezes 12. Parcelas dos 12 meses seguintes. */
  annual: number;
  /** monthly sobre a renda média. */
  incomePercentage: number | null;
}

/** Média dos três últimos meses fechados, a partir do primeiro mês com lançamento. */
export interface CommitmentIncome {
  monthlyAverage: number | null;
  periodStart: string | null;
  periodEnd: string | null;
  monthsConsidered: number;
  unavailableReason: "NO_INCOME" | "NOT_ALLOWED" | null;
}

export interface ExcludedCommitment {
  type: "installment" | "recurring";
  id: string;
  description: string;
  monthlyAmount: number;
  reason: "BILL_ALREADY_COUNTED";
  message: string;
}
