import { billedCards } from "@/lib/card-bill";
import { projectMissingParcels, type InstallmentPurchase } from "@/lib/installment-schedule";

type Entry = {
  description: string;
  cents: number;
  date: string;
  recurringId?: string;
  newPurchase?: boolean;
  installment?: { number: number; total: number };
};

type Cycle = {
  start: string;
  closing: string;
  due: string;
  /** Lançamentos já atribuídos à fatura, inclusive parcelas futuras. Créditos têm sinal negativo. */
  entries: Entry[];
  /** Apenas saldo ainda não lançado, na fatura de destino do pagamento parcial. */
  carry?: { cents: number; interestCents?: number | null; ratePercent?: number | null };
};

/** Um cartão por chamada. Datas civis de São Paulo (AAAA-MM-DD), limites inclusivos. */
export interface BillForecastInput {
  cardId: string;
  cardName: string;
  cycles: Cycle[] | null;
  /** Uma entrada por compra, incluindo todas as parcelas gravadas. Valores em reais como no cronograma. */
  purchases?: InstallmentPurchase[];
  recurring?: { id: string; description: string; cents: number; dayOfMonth: number; isActive: boolean }[];
  cardNames?: string[];
  /** Compras avulsas dos últimos ciclos completos, do mais recente para o mais antigo. */
  historyCents?: number[];
}

type Item = { description: string; cents: number; date?: string; estimated?: boolean };

function layer(label: string, items: Item[]) {
  return { label, items, cents: items.reduce((sum, item) => sum + item.cents, 0) };
}

function rolledBalance(carry: Cycle["carry"]): Item[] {
  if (!carry || carry.cents <= 0) return [];
  const items: Item[] = [{ description: "Saldo da fatura anterior", cents: carry.cents }];
  const interest =
    carry.interestCents ??
    (carry.ratePercent == null ? null : Math.round((carry.cents * carry.ratePercent) / 100));
  if (interest != null) items.push({ description: "Juros", cents: interest, estimated: true });
  return items;
}

const civilDate = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

function monthlyDates({ start, closing }: Cycle, day: number) {
  const dates: string[] = [];
  const month = new Date(start + "T12:00:00");
  month.setDate(1);
  while (civilDate(month) <= closing) {
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const date = civilDate(new Date(month.getFullYear(), month.getMonth(), Math.min(day, last)));
    if (date >= start && date <= closing) dates.push(date);
    month.setMonth(month.getMonth() + 1);
  }
  return dates;
}

function recurringItems(cycle: Cycle, input: BillForecastInput): Item[] {
  const cards = input.cardNames ?? [input.cardName];
  return (input.recurring ?? []).flatMap((rule) => {
    if (!rule.isActive || billedCards(rule.description, cards, input.cardName).length) return [];
    const dates = monthlyDates(cycle, rule.dayOfMonth);
    // Um ciclo alongado pode conter duas competências da mesma assinatura.
    for (const entry of cycle.entries) {
      if (entry.recurringId !== rule.id) continue;
      const index = dates.findIndex((date) => date.slice(0, 7) === entry.date.slice(0, 7));
      dates.splice(Math.max(index, 0), 1);
    }
    return dates.map((date) => ({ date, description: rule.description, cents: rule.cents, estimated: true }));
  });
}

function newPurchases(history: number[], entries: Entry[]) {
  if (history.length < 3) return null;
  const average = Math.round(history.slice(0, 3).reduce((sum, cents) => sum + cents, 0) / 3);
  const recorded = entries.reduce((sum, entry) => sum + (entry.newPurchase ? entry.cents : 0), 0);
  return { average, recorded, remaining: Math.max(0, average - recorded) };
}

const parcelName = (name: string, number: number, total: number) => `${name} · ${number}/${total}`;

export function forecastBills(input: BillForecastInput) {
  return (input.cycles ?? []).slice(0, 3).map((cycle) => {
    const { start, closing, due, entries, carry } = cycle;
    const saved = entries.flatMap(({ installment, description, cents, date }) =>
      installment
        ? [{ description: parcelName(description, installment.number, installment.total), cents, date }]
        : [],
    );
    const missing = projectMissingParcels(
      input.purchases ?? [],
      new Date(start + "T00:00:00"),
      new Date(closing + "T23:59:59.999"),
    ).map((parcel) => ({
      description: parcelName(parcel.description, parcel.currentInstallment, parcel.totalInstallments),
      cents: Math.round(parcel.amount * 100),
      date: civilDate(parcel.date),
      estimated: true,
    }));
    const layers = [
      layer(
        "Já registrado",
        entries.filter((entry) => !entry.installment),
      ),
      layer("Parcelas conhecidas", [...saved, ...missing]),
      layer("Recorrentes previstas", recurringItems(cycle, input)),
      layer("Saldo rolado e juros", rolledBalance(carry)),
    ].filter((group) => group.items.length);
    return {
      start,
      closing,
      due,
      layers,
      committedCents: layers.length ? layers.reduce((sum, group) => sum + group.cents, 0) : null,
      estimate: newPurchases(input.historyCents ?? [], entries),
      missingInterest: !!carry && carry.cents > 0 && carry.interestCents == null && carry.ratePercent == null,
    };
  });
}
