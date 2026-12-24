import { BUSINESS_TIME_ZONE, daysInMonth } from "./pluggy/dates";

const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE });
export const cashDay = (instant: Date) => dayFormatter.format(instant);

export function cashPeriod(year: number, month: number, now = new Date()) {
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  const start = prefix + "01";
  const end = prefix + daysInMonth(year, month);
  const today = cashDay(now);
  return { year, month, start, end, through: today < start ? null : today < end ? today : end };
}

type Period = ReturnType<typeof cashPeriod>;
type Bill = {
  origin: string;
  month: number;
  year: number;
  confirmed: boolean;
  purchases?: { date: string; description: string; cents: number }[];
};
type Bank = {
  id: string;
  name: string;
  itemId: string;
  enabled: boolean;
  replacesAccountLinkId: string | null;
  syncFrom: string;
  updated: string | null;
};
export interface BankRecord {
  accountLinkId: string;
  transactionId: string | null;
  providerId: string | null;
  sourceDate: string;
  sourceDescription: string;
  sourceAmountCents: number;
  sourceStatus: string;
  direction: string;
  currencyCode: string;
  disposition: string;
  reasonCode: string | null;
  type: string | null;
  investment: string | null;
  bill: Bill | null;
}

type Line = { date: string; description: string; account: string };
type CalendarLine = {
  date: string;
  description: string;
  origin: string;
  cents: number;
  card: boolean;
  pending?: boolean;
};
export interface CashInput {
  shared?: boolean;
  period: Period;
  origins: string[];
  banks: Bank[];
  records: BankRecord[];
  manual: (Line & { type: string; amount: number })[];
  mirrors: { itemId: string; date: string; origin: string; cents: number }[];
  calendar: CalendarLine[] | null;
}

export type Movement = Line & {
  cents: number;
  kind: "bill" | "transfer" | "deposit" | "withdrawal" | "other";
  counterpart: string | null;
  bill: Bill | null;
  note: string | null;
};
export type Review = Line & { cents: null; unsignedCents: number | null; note: string };
type Account = {
  name: string;
  group: "pf" | "pj";
  from: string | null;
  updated: string | null;
  coverage: "none" | "partial" | "synced";
  reconnected: boolean;
};
interface CashItems {
  shared: boolean;
  period: Period;
  accounts: Account[];
  movements: Movement[];
  pending: Movement[];
  review: Review[];
  calendar: CalendarLine[] | null;
}

function coverage(input: CashInput, name: string): Account {
  const links = input.banks.filter((bank) => bank.name === name);
  const from = links.map((bank) => bank.syncFrom).sort()[0] ?? null;
  const updated =
    links
      .flatMap((bank) => (bank.updated ? [bank.updated] : []))
      .sort()
      .at(-1) ?? null;
  const reconnected = links.some((link) => link.replacesAccountLinkId !== null);
  const { start, through } = input.period;
  const synced =
    links.length === 1 &&
    links[0].enabled &&
    !reconnected &&
    through &&
    from &&
    updated &&
    from <= start &&
    updated >= through;
  return {
    name,
    from,
    updated,
    reconnected,
    group: /\b(PJ|CNPJ|pessoa jur[ií]dica)\b/i.test(name) ? "pj" : "pf",
    coverage: synced ? "synced" : "none",
  };
}

function kindOf(row: BankRecord): Movement["kind"] {
  const debit = row.direction === "DEBIT";
  if (debit && (row.reasonCode === "bill_payment_debit" || row.bill)) return "bill";
  if (debit && (row.investment === "DEPOSIT" || /^(aplica[cç][aã]o|aporte)\b/i.test(row.sourceDescription)))
    return "deposit";
  if (!debit && (row.investment === "WITHDRAWAL" || /^resgate\b/i.test(row.sourceDescription))) return "withdrawal";
  if (row.type === "TRANSFER" || /^transf(er[eê]ncia)?\b/i.test(row.sourceDescription)) return "transfer";
  return "other";
}

// O espelho identifica um cartão possível, mas o ciclo que recebeu o crédito
// pode ser diferente da fatura paga. Nunca usar seu billId como vencimento.
function suggestedBill(input: CashInput, bank: Bank, debit: BankRecord): Bill | null {
  const matches = input.mirrors.filter(
    (mirror) =>
      bank.itemId &&
      mirror.itemId === bank.itemId &&
      mirror.cents === debit.sourceAmountCents &&
      Math.abs(Date.parse(mirror.date) - Date.parse(debit.sourceDate)) <= 4 * 86400000
  );
  if (matches.length !== 1) return null;
  const mirror = matches[0];
  const sameItem = new Set(input.banks.filter((link) => link.itemId === mirror.itemId).map((link) => link.id));
  const candidates = input.records.filter(
    (row) =>
      sameItem.has(row.accountLinkId) &&
      row.reasonCode === "bill_payment_debit" &&
      row.direction === "DEBIT" &&
      row.disposition !== "superseded" &&
      row.currencyCode === "BRL" &&
      row.sourceAmountCents === mirror.cents &&
      Math.abs(Date.parse(mirror.date) - Date.parse(row.sourceDate)) <= 4 * 86400000
  );
  if (candidates.length !== 1) return null;
  const { year, month } = input.period;
  return { year, month, origin: matches[0].origin, confirmed: false };
}

function pairTransfers(groups: Map<string, Movement[]>) {
  for (const rows of Array.from(groups.values())) {
    if (rows.length !== 2) continue;
    const [first, second] = rows;
    if (first.account === second.account || first.cents + second.cents !== 0) continue;
    first.kind = second.kind = "transfer";
    first.counterpart = second.account;
    second.counterpart = first.account;
  }
}

export function buildCashFlow(input: CashInput) {
  const { period, banks, manual, calendar } = input;
  const byId = new Map(banks.map((bank) => [bank.id, bank]));
  const names = new Set([...input.origins, ...banks.map((bank) => bank.name), ...manual.map((row) => row.account)]);
  const accounts = Array.from(names, (name) => coverage(input, name));
  const movements: Movement[] = [];
  const pending: Movement[] = [];
  const review: Review[] = manual.map(({ amount, type, ...line }) => ({
    ...line,
    cents: null,
    unsignedCents: Math.round(Math.abs(amount) * 100),
    note:
      type === "TRANSFER"
        ? "Transferência registrada à mão, sem confirmação do banco"
        : line.date > (period.through ?? "")
          ? "Registrado para uma data futura"
          : "Registrado à mão, sem confirmação do banco",
  }));
  const transfers = new Map<string, Movement[]>();
  const seenTransactions = new Set<string>();
  const seenProviders = new Set<string>();
  // A consulta entrega primeiro a versão mais recente. O identificador do
  // provedor só é canônico dentro da linhagem da mesma conta.
  const isProvisional = (row: BankRecord) =>
    row.sourceStatus === "PENDING" ||
    row.disposition === "pending" ||
    !period.through ||
    row.sourceDate > period.through;
  const records = [...input.records].sort((a, b) => Number(isProvisional(a)) - Number(isProvisional(b)));
  for (const row of records) {
    const bank = byId.get(row.accountLinkId);
    const date = row.sourceDate;
    if (!bank || row.disposition === "superseded" || date < period.start || date > period.end) continue;
    const line = { account: bank.name, description: row.sourceDescription, date };
    const amount = row.sourceAmountCents;
    const brl = row.currencyCode === "BRL" && row.reasonCode !== "foreign_currency";
    const valid = brl && Number.isSafeInteger(amount) && amount > 0;
    // A dúvida sobre adotar uma cópia local não altera o lançamento no banco.
    const ledgerReview =
      row.disposition === "needs_review" &&
      ["possible_duplicate", "ambiguous_legacy", "exclusion_reverted", "linked_transaction_deleted"].includes(
        row.reasonCode ?? ""
      );
    const usable = ledgerReview || ["created", "adopted", "excluded", "pending"].includes(row.disposition);
    if (
      !valid ||
      !usable ||
      !["CREDIT", "DEBIT"].includes(row.direction) ||
      !["POSTED", "PENDING"].includes(row.sourceStatus)
    ) {
      review.push({
        ...line,
        cents: null,
        unsignedCents: valid ? amount : null,
        note: !brl
          ? "Em outra moeda, sem valor em reais"
          : row.disposition === "before_cutoff"
            ? "Anterior ao início do extrato"
            : "Dados incompletos do banco",
      });
      continue;
    }
    let root = bank;
    const visited = new Set<string>();
    while (root.replacesAccountLinkId && !visited.has(root.id)) {
      visited.add(root.id);
      const previous = byId.get(root.replacesAccountLinkId);
      if (!previous) break;
      root = previous;
    }
    const providerKey = row.providerId && JSON.stringify([root.id, row.providerId]);
    if (
      (row.transactionId && seenTransactions.has(row.transactionId)) ||
      (providerKey && seenProviders.has(providerKey))
    )
      continue;
    if (row.transactionId) seenTransactions.add(row.transactionId);
    if (providerKey) seenProviders.add(providerKey);

    const kind = kindOf(row);
    const future = !period.through || date > period.through;
    const provisional = isProvisional(row);
    const movement: Movement = {
      ...line,
      kind,
      cents: row.direction === "DEBIT" ? -amount : amount,
      counterpart: null,
      bill: kind === "bill" ? (row.bill ?? suggestedBill(input, bank, row)) : null,
      note: future
        ? "Data futura"
        : provisional
          ? "Aguardando confirmação do banco"
          : ledgerReview
            ? "Confirmado pelo banco. Falta conferir se já está no gasto do mês"
            : row.reasonCode === "bill_payment_debit"
              ? "Fica fora do gasto do mês para a compra não contar duas vezes"
              : row.disposition === "excluded"
                ? "Fica fora do gasto do mês, mas conta no que saiu ou entrou"
                : null,
    };
    if (provisional) {
      pending.push(movement);
      continue;
    }
    movements.push(movement);
    // O mesmo valor ou descrição não identifica uma transferência. Exigir
    // identificador ponta a ponta do Pix em ambas as contas.
    if (
      (kind === "transfer" || kind === "other") &&
      row.providerId &&
      /^E\d{20}[A-Za-z0-9]{11}$/.test(row.providerId)
    ) {
      const group = transfers.get(row.providerId) ?? [];
      group.push(movement);
      transfers.set(row.providerId, group);
    }
  }
  pairTransfers(transfers);
  for (const account of accounts) {
    const hasRecord = movements.some((row) => row.account === account.name);
    if (!hasRecord) account.coverage = "none";
    else if (account.coverage !== "synced" || review.some((row) => row.account === account.name))
      account.coverage = "partial";
  }
  const byDay = (a: Line, b: Line) => a.date.localeCompare(b.date);
  return selectCashFlow(
    {
      shared: input.shared ?? false,
      period,
      accounts,
      movements: movements.sort(byDay),
      pending: pending.sort(byDay),
      review: review.sort(byDay),
      calendar,
    },
    "all"
  );
}

const sum = (rows: { cents: number }[]) => rows.reduce((total, row) => total + row.cents, 0);

function compare(calendar: CalendarLine[], outflows: Movement[]) {
  const spendingCents = sum(calendar);
  const cardCents = sum(calendar.filter((row) => row.card));
  const budgetPendingCents = sum(calendar.filter((row) => row.pending));
  const pendingCents = sum(calendar.filter((row) => !row.card && row.pending));
  const billCents = -sum(outflows.filter((row) => row.kind === "bill"));
  const depositCents = -sum(outflows.filter((row) => row.kind === "deposit"));
  const transferCents = -sum(outflows.filter((row) => row.kind === "transfer"));
  const differenceCents = -sum(outflows) - spendingCents;
  const residualCents = differenceCents + cardCents + pendingCents - billCents - depositCents - transferCents;
  return {
    spendingCents,
    cardCents,
    budgetPendingCents,
    pendingCents,
    billCents,
    depositCents,
    transferCents,
    residualCents,
    differenceCents,
  };
}

export function selectCashFlow(data: CashItems, filter: string) {
  const accounts = data.accounts.filter(
    (row) => filter === "all" || filter === row.group || filter === "account:" + row.name
  );
  const names = new Set(accounts.map((row) => row.name));
  const included = (row: Line) => names.has(row.account);
  const movements = data.movements.filter(included);
  const external = movements.filter((row) => !row.counterpart || !names.has(row.counterpart));
  const outflows = external.filter((row) => row.cents < 0);
  const inflowCents = sum(external.filter((row) => row.cents > 0));
  const outflowCents = -sum(outflows) || 0;
  const totals = movements.length ? { inflowCents, outflowCents, changeCents: inflowCents - outflowCents } : null;
  const calendar = filter === "all" && totals ? data.calendar : null;
  return {
    shared: data.shared,
    period: data.period,
    accounts,
    movements,
    pending: data.pending.filter(included),
    review: data.review.filter(included),
    totals,
    calendar,
    comparison: calendar ? compare(calendar, outflows) : null,
  };
}

export type CashFlowData = ReturnType<typeof buildCashFlow>;
