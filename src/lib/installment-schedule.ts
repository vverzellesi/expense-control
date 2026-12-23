import { MONTH_LABELS } from "./constants";
import { addMonthsClamped } from "./date-utils";
import { stripInstallmentMarker } from "./merchant-normalizer";

/**
 * Andamento de compras parceladas. O banco já guarda as parcelas futuras, então só
 * conta como paga a parcela com data até hoje.
 */
export interface Parcel {
  date: Date;
  amount: number;
  currentInstallment: number | null;
}

export interface InstallmentPurchase {
  id: string;
  description: string;
  totalInstallments: number;
  installmentAmount: number;
  parcels: Parcel[];
}

export interface PurchaseSummary {
  id: string;
  description: string;
  installmentAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  remainingInstallments: number;
  remainingAmount: number;
  /** Data da primeira parcela conhecida. */
  startDate: Date;
  /** Data da última parcela. */
  endDate: Date;
  isActive: boolean;
  schedule: Array<{ number: number; date: Date; amount: number }>;
}

const sumCents = (values: number[]) => values.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100;

/** Devolve null quando a compra não tem nenhum lançamento ativo. */
export function summarizePurchase(purchase: InstallmentPurchase, endOfToday: Date): PurchaseSummary | null {
  const parcels = [...purchase.parcels].sort((a, b) => a.date.getTime() - b.date.getTime());
  if (parcels.length === 0) return null;

  const firstNumber = parcels[0].currentInstallment ?? 1;
  const byNumber = new Map(
    parcels.map((parcel, i) => {
      const number = parcel.currentInstallment ?? firstNumber + i;
      return [number, { number, date: parcel.date, amount: Math.abs(parcel.amount) }] as const;
    })
  );
  for (let number = firstNumber; number <= purchase.totalInstallments; number++) {
    if (byNumber.has(number)) continue;
    byNumber.set(number, {
      number,
      date: addMonthsClamped(parcels[0].date, number - firstNumber),
      amount: purchase.installmentAmount,
    });
  }
  const schedule = Array.from(byNumber.values()).sort((a, b) => a.number - b.number);
  const pending = schedule.filter((parcel) => parcel.date > endOfToday);

  return {
    id: purchase.id,
    description: purchase.description,
    installmentAmount: purchase.installmentAmount,
    totalInstallments: purchase.totalInstallments,
    paidInstallments: purchase.totalInstallments - pending.length,
    remainingInstallments: pending.length,
    remainingAmount: sumCents(pending.map((parcel) => parcel.amount)),
    startDate: parcels[0].date,
    endDate: schedule[schedule.length - 1].date,
    isActive: pending.length > 0,
    schedule,
  };
}

export interface StandaloneParcel extends Parcel {
  id: string;
  description: string;
  origin: string;
  totalInstallments: number | null;
}

/** Parcelas sem grupo (Installment): junta as que são da mesma compra. */
export function groupStandaloneParcels(parcels: StandaloneParcel[]): InstallmentPurchase[] {
  const purchases = new Map<string, InstallmentPurchase>();
  for (const parcel of parcels) {
    if (!parcel.currentInstallment || !parcel.totalInstallments) continue;
    const start = addMonthsClamped(parcel.date, 1 - parcel.currentInstallment);
    const description = stripInstallmentMarker(parcel.description);
    const amount = Math.abs(parcel.amount);
    const key = [
      description.toLowerCase(), parcel.origin, parcel.totalInstallments, Math.round(amount * 100),
      start.getFullYear(), start.getMonth(),
    ].join("|");
    const purchase = purchases.get(key);
    if (purchase) purchase.parcels.push(parcel);
    else {
      purchases.set(key, {
        id: parcel.id,
        description,
        totalInstallments: parcel.totalInstallments,
        installmentAmount: amount,
        parcels: [parcel],
      });
    }
  }
  return Array.from(purchases.values());
}

/** Soma das parcelas de cada mês, a partir de month (1-12). */
export function buildPurchaseTimeline(purchases: PurchaseSummary[], year: number, month: number, months: number) {
  return Array.from({ length: months }, (_, i) => {
    const target = new Date(year, month - 1 + i, 1);
    const amounts = purchases.flatMap((purchase) =>
      purchase.schedule
        .filter(({ date }) => date.getFullYear() === target.getFullYear() && date.getMonth() === target.getMonth())
        .map((parcel) => parcel.amount)
    );
    return {
      monthLabel: `${MONTH_LABELS[target.getMonth()]}/${String(target.getFullYear()).slice(2)}`,
      total: sumCents(amounts),
    };
  });
}
