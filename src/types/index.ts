import type { CycleHistory } from "@/lib/card-cycle";
import type { DayToDayEstimate, FutureIncome, InstallmentEnd } from "@/lib/projection-estimate";

export type TransactionType = "INCOME" | "EXPENSE" | "TRANSFER";

// Special transaction types for credit card statements
export type SpecialTransactionType =
  | "BILL_PAYMENT"      // Pagamento de fatura (crédito)
  | "BILL_CARRYOVER"    // Saldo anterior de fatura
  | "FINANCING"         // Parcelamento de fatura
  | "REFUND"            // Estorno
  | "FEE"               // Tarifa, anuidade
  | "IOF"               // IOF de transação internacional
  | "CURRENCY_SPREAD"   // Spread de cotação
  | null;

export interface Transaction {
  id: string;
  description: string;
  amount: number;
  date: Date | string;
  type: TransactionType;
  origin: string;
  categoryId: string | null;
  category?: Category | null;
  isFixed: boolean;
  isInstallment: boolean;
  installmentId: string | null;
  installment?: Installment | null;
  currentInstallment: number | null;
  totalInstallments: number | null;
  recurringExpenseId: string | null;
  recurringExpense?: RecurringExpense | null;
  tags: string | null;
  categoryTagId: string | null;
  categoryTag?: CategoryTag | null;
  deletedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  // Space/shared account fields
  isPrivate: boolean;
  spaceId: string | null;
  createdByUserId: string | null;
}

export interface RecurringExpense {
  id: string;
  description: string;
  defaultAmount: number;
  dayOfMonth: number;
  type: TransactionType;
  origin: string;
  categoryId: string | null;
  category?: Category | null;
  isActive: boolean;
  autoGenerate: boolean; // false = aguarda importação e vincula
  transactions?: Transaction[];
  createdAt: Date | string;
  updatedAt: Date | string;
}

export type FlexibilityType = "ESSENTIAL" | "NEGOTIABLE" | "VARIABLE";

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  flexibilityType?: FlexibilityType | null;
}

export interface Installment {
  id: string;
  description: string;
  totalAmount: number;
  totalInstallments: number;
  installmentAmount: number;
  startDate: Date | string;
  origin: string;
  transactions?: Transaction[];
}

export type OriginType = "CREDIT_CARD" | "DEBIT" | "PIX" | "OTHER";

export interface Origin {
  id: string;
  name: string;
  type: OriginType;
  creditLimit: number | null;
  rotativoRateMonth: number | null;
  parcelamentoRate: number | null;
  cetAnual: number | null;
  billingCycleDay: number | null;
  dueDateDay: number | null;
  cycleHistory?: CycleHistory;
}

export interface Budget {
  id: string;
  categoryId: string;
  category?: Category;
  amount: number;
  isActive: boolean;
}

export interface CategoryRule {
  id: string;
  keyword: string;
  categoryId: string;
  category?: Category;
}

export interface CategoryTag {
  id: string;
  name: string;
  keywords: string;
  categoryId: string;
  category?: Category;
}

export interface MonthSummary {
  income: number;
  expense: number;
  balance: number;
}

export interface CategorySummary {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  total: number;
  percentage: number;
  previousTotal: number | null;
  changePercentage: number | null;
}

export interface ImportedTransaction {
  description: string;
  amount: number;
  date: Date;
  suggestedCategoryId?: string;
  isInstallment: boolean;
  currentInstallment?: number;
  totalInstallments?: number;
  type?: TransactionType;
  confidence?: number;
  isRecurring?: boolean;
  recurringName?: string;
  specialType?: SpecialTransactionType;
  specialTypeWarning?: string; // Aviso para o usuário sobre transações especiais
}

// OCR Types
export interface OCRResult {
  text: string;
  confidence: number;
}

export interface StatementTransaction {
  date: Date;
  description: string;
  amount: number;
  type: TransactionType;
  transactionKind?: string; // PIX, TED, BOLETO, etc.
  confidence: number;
}

export interface StatementParseResult {
  bank: string;
  transactions: StatementTransaction[];
  averageConfidence: number;
}

// Projection Types
export interface ProjectionInstallmentItem {
  description: string;
  amount: number;
  currentInstallment: number;
  totalInstallments: number;
}

export interface ProjectionRecurringItem {
  description: string;
  amount: number;
  type: TransactionType;
  /** Meses futuros: por que o valor é estimativa, quando a recorrente varia. */
  estimate?: string;
}

export interface MonthProjection {
  month: number;
  year: number;
  monthLabel: string; // "fev/26"
  isCurrentMonth: boolean;

  // Gastos reais (apenas mês atual)
  actualExpenses: number;
  actualIncome: number;

  // Parcelas (do DB)
  installmentsTotal: number;
  installmentsCount: number;
  installments: ProjectionInstallmentItem[];

  // Recorrentes projetados (apenas os pendentes no mês atual)
  recurringExpenses: number;
  recurringIncome: number;
  recurringItems: ProjectionRecurringItem[];

  // Gasto do dia a dia estimado. Zero no mês atual, que usa o realizado, e sem estimativa.
  dayToDayEstimate: number;

  // Totais
  totalExpenses: number;
  totalIncome: number;
  projectedBalance: number;
  isNegative: boolean;
}

export interface ProjectionTotals {
  totalInstallments: number;
  totalRecurringExpenses: number;
  totalRecurringIncome: number;
  totalDayToDay: number;
  /** Soma das sobras dos meses estimados, sem o mês atual. */
  netProjectedBalance: number;
}

/** Do que são feitos os meses estimados. */
export interface ProjectionEstimate {
  dayToDay: DayToDayEstimate;
  income: FutureIncome;
}

export interface ProjectionResponse {
  months: MonthProjection[];
  totals: ProjectionTotals;
  estimate: ProjectionEstimate;
  /** Parcelamentos que terminam no período, a partir do mês atual. */
  installmentEnds: InstallmentEnd[];
}

// Savings History Types
export interface SavingsHistory {
  id: string;
  month: number;
  year: number;
  goal: number;
  actual: number;
  isAchieved: boolean;
  percentage: number;
  createdAt: Date | string;
}

// Weekly Summary Types
export interface WeeklySummary {
  currentWeek: {
    total: number;
    count: number;
    startDate: string;
    endDate: string;
  };
  previousWeek: {
    total: number;
    count: number;
  };
  changePercentage: number | null;
}

// Unusual Transaction Types
export interface UnusualTransaction {
  id: string;
  description: string;
  amount: number;
  date: Date | string;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  categoryAverage: number;
  exceedsBy: number; // Percentage above average
}

// Weekly Breakdown Types (gastos por semana do mês)
export interface WeekData {
  weekNumber: number; // 1, 2, 3, 4, 5
  startDate: string;
  endDate: string;
  total: number;
  count: number;
  dailyAverage: number;
  categories: {
    categoryId: string;
    categoryName: string;
    categoryColor: string;
    total: number;
  }[];
}

export interface WeeklyBreakdown {
  weeks: WeekData[];
  highestWeek: number; // semana com mais gastos
  lowestWeek: number; // semana com menos gastos
  averagePerWeek: number;
}

// ==========================================
// SIMULATION TYPES
// ==========================================

export interface Simulation {
  id: string;
  userId: string;
  description: string;
  totalAmount: number;
  totalInstallments: number;
  categoryId: string | null;
  category?: Category | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface BaselineMonth {
  month: number;
  year: number;
  label: string;
  /** Fixas, parcelas e dia a dia estimado. */
  currentExpenses: number;
  recurringExpenses: number;
  installmentsTotal: number;
  dayToDayEstimate: number;
}

export interface SimulationData {
  /** Renda mensal prevista, com a mesma regra da Projeção. */
  averageIncome: number;
  months: BaselineMonth[];
  estimate: ProjectionEstimate;
}

// ==========================================
// INVESTMENT TYPES
// ==========================================

export type InvestmentTransactionType = "DEPOSIT" | "WITHDRAWAL";

export interface InvestmentCategory {
  id: string;
  name: string;
  color: string;
  icon?: string | null;
  isDefault: boolean;
}

export interface Investment {
  id: string;
  name: string;
  description?: string | null;
  category: InvestmentCategory;
  categoryId: string;
  currentValue: number;
  totalInvested: number;
  totalWithdrawn: number;
  totalReturn: number; // Calculated: currentValue - totalInvested + totalWithdrawn
  totalReturnPercent: number; // Calculated: (totalReturn / totalInvested) * 100
  goalAmount?: number | null;
  goalProgress?: number | null; // Calculated: goalAmount ? (currentValue / goalAmount) * 100 : null
  broker?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface InvestmentTransaction {
  id: string;
  investmentId: string;
  type: InvestmentTransactionType;
  amount: number;
  date: Date | string;
  notes?: string | null;
  linkedTransactionId?: string | null;
  createdAt: Date | string;
}

export interface InvestmentSnapshot {
  month: number;
  year: number;
  totalValue: number;
  totalInvested: number;
  totalWithdrawn: number;
}

export interface InvestmentSummary {
  totalValue: number;
  totalInvested: number;
  totalWithdrawn: number;
  totalReturn: number;
  totalReturnPercent: number;
  byCategory: {
    id: string;
    name: string;
    color: string;
    value: number;
    percent: number;
  }[];
  goalsProgress: {
    investmentId: string;
    name: string;
    current: number;
    goal: number;
    percent: number;
  }[];
  investmentCount: number;
}

export interface InvestmentWithTransactions extends Investment {
  transactions: InvestmentTransaction[];
}

// ==========================================
// BILL PAYMENT TYPES
// ==========================================

export type BillPaymentType = 'PARTIAL' | 'FINANCED';

export interface BillPayment {
  id: string;
  billMonth: number;
  billYear: number;
  origin: string;
  totalBillAmount: number;
  amountPaid: number;
  amountCarried: number;
  paymentType: BillPaymentType;
  installmentId?: string;
  interestRate?: number;
  interestAmount?: number;
  entryTransactionId?: string;
  carryoverTransactionId?: string;
  linkedTransactionId?: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
}
