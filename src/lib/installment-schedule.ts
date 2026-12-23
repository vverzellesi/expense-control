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

/** Fim de semana e mês curto mudam o dia da cobrança de uma parcela para outra. */
const MAX_DAY_SHIFT = 3;

interface ParcelCandidate {
  parcel: StandaloneParcel;
  /** Posição na lista recebida, para manter a ordem do resultado. */
  index: number;
  number: number;
  total: number;
  cents: number;
  /** Dia da primeira parcela, calculado a partir desta. */
  startDay: number;
}

const dayDistance = (a: ParcelCandidate[], b: ParcelCandidate[]) =>
  Math.min(...a.flatMap((x) => b.map((y) => Math.abs(x.startDay - y.startDay))));

const sharesNumber = (a: ParcelCandidate[], b: ParcelCandidate[]) =>
  a.some((x) => b.some((y) => x.number === y.number));

/** Separa parcelas de mesmo valor em compras: o número da parcela não se repete na mesma compra. */
function splitByNumber(candidates: ParcelCandidate[]): ParcelCandidate[][] {
  const purchases: ParcelCandidate[][] = [];
  const nearest = (candidate: ParcelCandidate) =>
    purchases
      .filter((purchase) => !sharesNumber(purchase, [candidate]))
      .sort((a, b) => dayDistance(a, [candidate]) - dayDistance(b, [candidate]))[0];

  const numbers = Array.from(new Set(candidates.map(({ number }) => number))).sort((a, b) => a - b);
  for (const number of numbers) {
    // Com duas parcelas de mesmo número, a de dia mais próximo escolhe a compra primeiro.
    const distance = (candidate: ParcelCandidate) =>
      Math.min(...purchases.map((purchase) => dayDistance(purchase, [candidate])));
    const sameNumber = candidates
      .filter((candidate) => candidate.number === number)
      .map((candidate) => ({ candidate, distance: distance(candidate) }))
      .sort((a, b) => (a.distance === b.distance ? 0 : a.distance - b.distance));
    for (const { candidate } of sameNumber) {
      const purchase = nearest(candidate);
      if (purchase) purchase.push(candidate);
      else purchases.push([candidate]);
    }
  }
  return purchases;
}

/**
 * Diferença que a divisão do total explica: um centavo entre parcelas ou a sobra inteira,
 * menor que um centavo por parcela, só na primeira ou só na última.
 */
function isRoundingDifference(a: ParcelCandidate[], b: ParcelCandidate[]): boolean {
  const difference = Math.abs(a[0].cents - b[0].cents);
  if (difference === 1) return true;
  const { total } = a[0];
  const isEdge = (purchase: ParcelCandidate[]) =>
    purchase.length === 1 && (purchase[0].number === 1 || purchase[0].number === total);
  return difference > 0 && difference < total && (isEdge(a) || isEdge(b));
}

/** Junta compras que só diferem no arredondamento. Com mais de um valor possível, mantém separado. */
function joinRounded(purchases: ParcelCandidate[][]): ParcelCandidate[][] {
  const matchesOf = (purchase: ParcelCandidate[]) =>
    purchases.filter(
      (other) =>
        !sharesNumber(purchase, other) &&
        dayDistance(purchase, other) <= MAX_DAY_SHIFT &&
        isRoundingDifference(purchase, other)
    );
  const matches = new Map(purchases.map((purchase) => [purchase, matchesOf(purchase)]));
  const isAmbiguous = (purchase: ParcelCandidate[]) =>
    new Set(matches.get(purchase)!.map((other) => other[0].cents)).size > 1;

  const used = new Set<ParcelCandidate[]>();
  const joined: ParcelCandidate[][] = [];
  for (const purchase of purchases) {
    if (used.has(purchase)) continue;
    used.add(purchase);
    const [match] = isAmbiguous(purchase)
      ? []
      : matches
          .get(purchase)!
          .filter((other) => !used.has(other) && !isAmbiguous(other))
          .sort((a, b) => dayDistance(purchase, a) - dayDistance(purchase, b));
    if (match) used.add(match);
    joined.push(match ? [...purchase, ...match] : purchase);
  }
  return joined;
}

/** Valor da maioria das parcelas. No empate vale o da última, porque a sobra costuma vir na primeira. */
function usualCents(candidates: ParcelCandidate[]): number {
  const count = (cents: number) => candidates.filter((candidate) => candidate.cents === cents).length;
  return [...candidates].sort((a, b) => count(b.cents) - count(a.cents) || b.number - a.number)[0].cents;
}

/**
 * Parcelas sem grupo (Installment): junta as que são da mesma compra. Tolera só diferença
 * de arredondamento no valor. Na dúvida, mantém as compras separadas.
 */
export function groupStandaloneParcels(parcels: StandaloneParcel[]): InstallmentPurchase[] {
  // Mesma loja, origem, número de parcelas e mês de início. Dentro, por valor.
  const similar = new Map<string, Map<number, ParcelCandidate[]>>();
  parcels.forEach((parcel, index) => {
    if (!parcel.currentInstallment || !parcel.totalInstallments) return;
    const start = addMonthsClamped(parcel.date, 1 - parcel.currentInstallment);
    const cents = Math.round(Math.abs(parcel.amount) * 100);
    const key = [
      stripInstallmentMarker(parcel.description).toLowerCase(), parcel.origin, parcel.totalInstallments,
      start.getFullYear(), start.getMonth(),
    ].join("|");
    const byAmount = similar.get(key) ?? new Map<number, ParcelCandidate[]>();
    similar.set(key, byAmount);
    const candidate = {
      parcel, index, cents, number: parcel.currentInstallment, total: parcel.totalInstallments, startDay: start.getDate(),
    };
    byAmount.set(cents, [...(byAmount.get(cents) ?? []), candidate]);
  });

  return Array.from(similar.values())
    .flatMap((byAmount) => joinRounded(Array.from(byAmount.values()).flatMap(splitByNumber)))
    .map((candidates) => [...candidates].sort((a, b) => a.index - b.index))
    .sort(([a], [b]) => a.index - b.index)
    .map((candidates) => {
      const [{ parcel, total }] = candidates;
      return {
        id: parcel.id,
        description: stripInstallmentMarker(parcel.description),
        totalInstallments: total,
        installmentAmount: usualCents(candidates) / 100,
        parcels: candidates.map((candidate) => candidate.parcel),
      };
    });
}

export interface ProjectedParcel {
  id: string;
  description: string;
  amount: number;
  date: Date;
  currentInstallment: number;
  totalInstallments: number;
}

/**
 * Parcelas das compras que ainda não foram gravadas, com data entre start e end. Uma vez
 * por compra. As já gravadas ficam de fora, porque quem chama as soma pelo próprio lançamento.
 */
export function projectMissingParcels(purchases: InstallmentPurchase[], start: Date, end: Date): ProjectedParcel[] {
  return purchases.flatMap((purchase) => {
    const recorded = new Set(purchase.parcels.map((parcel) => parcel.date));
    const schedule = summarizePurchase(purchase, end)?.schedule ?? [];
    return schedule
      .filter(({ date }) => !recorded.has(date) && date >= start && date <= end)
      .map(({ number, date, amount }) => ({
        id: `${purchase.id}-projected-${number}`,
        description: purchase.description,
        amount,
        date,
        currentInstallment: number,
        totalInstallments: purchase.totalInstallments,
      }));
  });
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
