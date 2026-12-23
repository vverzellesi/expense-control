import { describe, expect, it } from "vitest";
import { buildCashFlow, cashPeriod, selectCashFlow, type BankRecord, type CashInput } from "./cash-flow";

const period = cashPeriod(2026, 12, new Date("2026-12-24T01:00:00Z"));
const bank = {
  id: "a",
  name: "Conta Azul",
  itemId: "conexão",
  replacesAccountLinkId: null,
  syncFrom: "2026-11-01",
  updated: "2026-12-23",
  enabled: true,
};
const other = { ...bank, id: "b", name: "Conta PJ" };
const debit: BankRecord = {
  accountLinkId: "a",
  sourceDate: "2026-12-10",
  direction: "DEBIT",
  sourceAmountCents: 40001,
  disposition: "excluded",
  reasonCode: "bill_payment_debit",
  sourceStatus: "POSTED",
  currencyCode: "BRL",
  sourceDescription: "Pagamento",
  providerId: null,
  transactionId: null,
  type: null,
  investment: null,
  bill: null,
};
const input: CashInput = {
  period,
  banks: [bank],
  origins: [bank.name, other.name],
  records: [debit],
  manual: [],
  mirrors: [],
  calendar: [],
};

describe("Caixa pelo extrato", () => {
  it("respeita o dia de São Paulo e a virada do ano", () => {
    expect(period.through).toBe("2026-12-23");
    expect(cashPeriod(2026, 12, new Date("2027-01-01T01:00Z")).through).toBe("2026-12-31");
    expect(cashPeriod(2027, 1, new Date("2027-01-01T01:00Z")).through).toBeNull();
    expect(cashPeriod(2024, 2).end).toBe("2024-02-29");
  });

  it("inclui o pagamento excluído uma vez, separa provisórios, futuros e moeda sem conversão", () => {
    const result = buildCashFlow({
      ...input,
      records: [
        debit,
        { ...debit, disposition: "superseded" },
        { ...debit, sourceDate: "2026-11-30" },
        { ...debit, direction: "CREDIT", disposition: "created", reasonCode: null, sourceAmountCents: 10 },
        { ...debit, sourceStatus: "PENDING", disposition: "created" },
        { ...debit, sourceDate: "2026-12-24" },
        { ...debit, currencyCode: "USD" },
        { ...debit, direction: "?" },
      ],
    });
    expect(result.totals).toEqual({ inflowCents: 10, outflowCents: 40001, changeCents: -39991 });
    expect(result.movements[0]).toMatchObject({ kind: "bill", cents: -40001 });
    expect(result.pending).toHaveLength(2);
    expect(result.review).toHaveLength(2);
    expect(result.review.every((row) => row.cents === null)).toBe(true);
    expect(result.accounts[1].coverage).toBe("none");
    expect(selectCashFlow(result, "pj").totals).toBeNull();
  });

  it("mantém as duas pontas no detalhe e só neutraliza o par comprovado dentro da seleção", () => {
    const transfer = {
      ...debit,
      reasonCode: null,
      type: "TRANSFER",
      disposition: "created",
      providerId: "E12345678202612101234ABCDEFGHIJK",
    };
    const credit = { ...transfer, accountLinkId: "b", direction: "CREDIT" };
    const data = { ...input, banks: [bank, other], records: [transfer, credit] };
    const result = buildCashFlow(data);
    expect(result.totals).toEqual({ inflowCents: 0, outflowCents: 0, changeCents: 0 });
    expect(result.movements).toHaveLength(2);
    expect(selectCashFlow(result, "pf").totals?.changeCents).toBe(-40001);
    expect(selectCashFlow(result, "pj").totals?.changeCents).toBe(40001);
    expect(selectCashFlow(result, "account:Conta PJ").comparison).toBeNull();
    expect(buildCashFlow({ ...data, records: [transfer, { ...credit, providerId: null }] }).totals?.inflowCents).toBe(
      40001
    );
    expect(
      buildCashFlow({ ...data, records: [transfer, { ...credit, sourceDate: "2026-12-24" }] }).movements[0].counterpart
    ).toBeNull();
  });

  it("preserva histórico na reconexão sem duplicar a mesma transação ou o identificador na linhagem", () => {
    const replacement = { ...bank, id: "novo", replacesAccountLinkId: bank.id };
    const result = buildCashFlow({
      ...input,
      banks: [{ ...bank, enabled: false }, replacement],
      records: [
        { ...debit, transactionId: "um" },
        { ...debit, transactionId: "um", accountLinkId: "novo" },
        { ...debit, providerId: "dois" },
        { ...debit, providerId: "dois", accountLinkId: "novo" },
        { ...debit, sourceDate: "2026-12-01" },
      ],
    });
    expect(result.accounts[0]).toMatchObject({ reconnected: true, coverage: "partial" });
    expect(result.movements).toHaveLength(3);
  });

  it("não converte lançamento manual ou transferência sem sentido em caixa", () => {
    const result = buildCashFlow({
      ...input,
      records: [],
      banks: [],
      manual: [{ account: other.name, date: period.start, description: "Repasse", amount: 42, type: "TRANSFER" }],
    });
    expect(result.totals).toBeNull();
    expect(result.review[0]).toMatchObject({ cents: null, unsignedCents: 4200 });
    expect(result.comparison).toBeNull();
  });

  it("explica em centavos o crédito líquido, as faturas, aplicações e o restante", () => {
    const result = buildCashFlow({
      ...input,
      records: [
        debit,
        { ...debit, reasonCode: null, sourceAmountCents: 10, investment: "DEPOSIT" },
        { ...debit, reasonCode: null, direction: "CREDIT", investment: "WITHDRAWAL" },
        { ...debit, reasonCode: null, sourceAmountCents: 15 },
      ],
      calendar: [
        { description: "Compra", date: period.start, origin: "Cartão", card: true, cents: 62001 },
        { description: "Estorno", date: period.start, origin: "Cartão", card: true, cents: -100 },
      ],
    });
    expect(result.movements[2].kind).toBe("withdrawal");
    expect(result.comparison).toMatchObject({
      spendingCents: 61901,
      cardCents: 61901,
      billCents: 40001,
      depositCents: 10,
      residualCents: 15,
      differenceCents: -21875,
    });
  });

  it("só sugere o cartão com espelho único na mesma conexão e janela da regra", () => {
    const mirror = { itemId: bank.itemId, date: "2026-12-14", origin: "Cartão A", cents: 40001 };
    const run = (...mirrors: (typeof mirror)[]) => buildCashFlow({ ...input, mirrors }).movements[0].bill;
    expect(run(mirror)).toMatchObject({ origin: mirror.origin, confirmed: false });
    expect(run(mirror, { ...mirror, origin: "Outro" })).toBeNull();
    expect(run({ ...mirror, itemId: "outra" })).toBeNull();
    expect(run({ ...mirror, date: "2026-12-15" })).toBeNull();
  });
});

it("separa orçamento pendente sem retirar novamente o provisório no cartão", () => {
  const result = buildCashFlow({
    ...input,
    calendar: [
      { origin: "Cartão", description: "A", date: period.start, cents: 110, card: true, pending: true },
      { origin: bank.name, description: "B", date: period.start, cents: 203, card: false, pending: true },
    ],
  });
  expect(result.comparison).toMatchObject({
    budgetPendingCents: 313,
    cardCents: 110,
    pendingCents: 203,
    residualCents: 0,
  });
});

it("não descarta débito liquidado por divergência com o orçamento e separa identidade bancária ambígua", () => {
  const result = buildCashFlow({
    ...input,
    records: [
      { ...debit, reasonCode: "possible_duplicate", disposition: "needs_review" },
      { ...debit, reasonCode: "ambiguous_provider_id", disposition: "needs_review" },
    ],
  });
  expect(result.totals?.outflowCents).toBe(40001);
  expect(result.review).toHaveLength(1);
});

it("não reutiliza o mesmo crédito para dois débitos candidatos", () => {
  const result = buildCashFlow({
    ...input,
    records: [debit, debit],
    mirrors: [{ itemId: bank.itemId, date: debit.sourceDate, origin: "Cartão", cents: 40001 }],
  });
  expect(result.movements.every((row) => row.bill === null)).toBe(true);
});

it("reconhece Pix pelo identificador ponta a ponta, mesmo quando importado como renda e despesa", () => {
  const base = { ...debit, sourceDescription: "Pix", reasonCode: null, providerId: "E12345678202612101234ABCDEFGHIJK" };
  const result = buildCashFlow({
    ...input,
    banks: [bank, other],
    records: [
      { ...base, type: "EXPENSE" },
      { ...base, accountLinkId: "b", type: "INCOME", direction: "CREDIT" },
    ],
  });
  expect(result.totals).toMatchObject({ outflowCents: 0, inflowCents: 0 });
  expect(result.movements[0].counterpart).toBe(other.name);
});

it("prefere a confirmação a uma cópia provisória e rejeita disposição desconhecida", () => {
  const result = buildCashFlow({
    ...input,
    records: [
      { ...debit, transactionId: "mesma", sourceStatus: "PENDING" },
      { ...debit, transactionId: "mesma" },
      { ...debit, disposition: "unknown" },
    ],
  });
  expect(result.movements).toHaveLength(1);
  expect(result.pending).toHaveLength(0);
  expect(result.review).toHaveLength(1);
});

it("reproduz em centavos a diferença da prévia e soma as variações individuais", () => {
  const result = buildCashFlow({
    ...input,
    banks: [bank, other],
    records: [
      { ...debit, sourceAmountCents: 50000 },
      { ...debit, reasonCode: null, sourceAmountCents: 229000 },
      { ...debit, accountLinkId: "b", reasonCode: null, sourceAmountCents: 50000 },
      { ...debit, accountLinkId: "b", reasonCode: null, direction: "CREDIT", sourceAmountCents: 600000 },
    ],
    calendar: [
      { date: period.start, origin: "Cartão", description: "Compras", card: true, cents: 66000 },
      { date: period.start, origin: "Cartão", description: "Estorno", card: true, cents: -4000 },
      { date: period.start, origin: "Contas", description: "Demais débitos", card: false, cents: 279000 },
    ],
  });
  expect(result.totals).toEqual({ inflowCents: 600000, outflowCents: 329000, changeCents: 271000 });
  expect(result.comparison).toMatchObject({ spendingCents: 341000, differenceCents: -12000, residualCents: 0 });
  expect(selectCashFlow(result, "pf").totals!.changeCents + selectCashFlow(result, "pj").totals!.changeCents).toBe(
    271000
  );
});
