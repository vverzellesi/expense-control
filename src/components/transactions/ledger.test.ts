import { describe, expect, it, vi } from "vitest";
import type { Category, Transaction } from "@/types";

vi.mock("@/lib/merchant-display", () => {
  const isUnnamedCardPurchase = (description: string) => description.startsWith("Compra a Vista");
  return {
    isUnnamedCardPurchase,
    merchantLabel: (description: string) =>
      isUnnamedCardPurchase(description) ? "Compra no cartão, nome pendente" : description.replace(/ - SAO PAULO BR$/, ""),
  };
});

import {
  awaitsBankName, categoryPayload, createSuggester, dayLabel, dayOf, displayName, groupByDay, groupByMonth,
  historySummary, installmentLabel, needsReview, normalizeText, parseTags, similarTo, totalsOf,
} from "./ledger";

let sequence = 0;
const make = (fields: Partial<Transaction>): Transaction => ({
  id: "t" + ++sequence,
  description: "Padaria",
  amount: -10,
  date: "2026-03-10T15:00:00.000Z",
  type: "EXPENSE",
  origin: "Conta de teste",
  categoryId: null,
  isFixed: false,
  isInstallment: false,
  installmentId: null,
  currentInstallment: null,
  totalInstallments: null,
  recurringExpenseId: null,
  tags: null,
  categoryTagId: null,
  deletedAt: null,
  createdAt: "2026-03-10T15:00:00.000Z",
  updatedAt: "2026-03-10T15:00:00.000Z",
  isPrivate: false,
  spaceId: null,
  createdByUserId: null,
  ...fields,
});
const category = (id: string): Category => ({ id, name: id, color: "#000000", icon: null });
const today = new Date(2026, 2, 10, 9);

describe("totais e dias", () => {
  it("soma em centavos e deixa transferências de fora", () => {
    const items = [
      make({ amount: -0.1 }),
      make({ amount: -0.2 }),
      make({ amount: 123456.78, type: "INCOME" }),
      make({ amount: -5000, type: "TRANSFER" }),
    ];
    expect(totalsOf(items)).toEqual({ expense: 0.3, income: 123456.78, difference: 123456.48 });
  });

  it("agrupa por dia, do mais novo ao mais antigo, só com as saídas no total", () => {
    const groups = groupByDay(
      [
        make({ date: "2026-03-08T15:00:00.000Z", amount: -7 }),
        make({ amount: -10 }),
        make({ amount: 90, type: "INCOME" }),
        make({ amount: 90, type: "TRANSFER" }),
      ],
      today
    );
    expect(groups.map(({ day, expense, transactions }) => [day, expense, transactions.length])).toEqual([
      ["2026-03-10", 10, 3],
      ["2026-03-08", 7, 1],
    ]);
  });

  it("mantém a ordem dentro do dia, qualquer que seja a ordem da API", () => {
    const older = make({ createdAt: "2026-03-10T10:00:00.000Z" });
    const newer = make({ createdAt: "2026-03-10T11:00:00.000Z" });
    for (const items of [[older, newer], [newer, older]]) {
      expect(groupByDay(items, today)[0].transactions.map(({ id }) => id)).toEqual([newer.id, older.id]);
    }
  });

  it("nomeia os dias", () => {
    expect(dayLabel("2026-03-10", today)).toBe("Hoje, terça-feira, 10");
    expect(dayLabel("2026-03-09", today)).toBe("Ontem, segunda-feira, 9");
    expect(dayLabel("2026-03-08", today)).toBe("Domingo, 8");
    expect(dayLabel("2026-03-08", today, true)).toBe("Domingo, 8 de março");
    expect(dayLabel("2025-12-31", today, true)).toBe("Quarta-feira, 31 de dezembro de 2025");
  });

  it("lê o dia gravado sem deslocar o fuso", () => {
    expect(dayOf({ date: "2026-03-01T00:00:00.000Z" })).toBe("2026-03-01");
    expect(dayOf({ date: new Date(2026, 2, 1, 12) })).toBe("2026-03-01");
  });
});

describe("texto do lançamento", () => {
  it("tira a parcela do nome só em compras parceladas", () => {
    const parcel = make({ description: "Loja (3/10)", isInstallment: true, currentInstallment: 3, totalInstallments: 10 });
    expect([displayName(parcel), installmentLabel(parcel)]).toEqual(["Loja", "3 de 10"]);
    const plain = make({ description: "Sala 3/10" });
    expect([displayName(plain), installmentLabel(plain)]).toEqual(["Sala 3/10", null]);
  });

  it("tolera tags inválidas e normaliza a busca", () => {
    expect(parseTags('["a","b"]')).toEqual(["a", "b"]);
    expect(parseTags("inválido")).toEqual([]);
    expect(parseTags('{"a":1}')).toEqual([]);
    expect(normalizeText(" CAFÉ da Manhã ")).toBe("cafe da manha");
  });
});

describe("revisão", () => {
  it("conta só saídas sem categoria", () => {
    expect(needsReview(make({}))).toBe(true);
    expect(needsReview(make({ categoryId: "a" }))).toBe(false);
    expect(needsReview(make({ type: "INCOME" }))).toBe(false);
    expect(needsReview(make({ type: "TRANSFER" }))).toBe(false);
  });

  it("acha o mesmo estabelecimento, sem misturar tipos", () => {
    const base = make({ description: "PAG*Mercado Teste" });
    const same = make({ description: "mercado teste" });
    expect(similarTo(base, [base, same, make({ description: "Mercado Teste", type: "INCOME" }), make({})])).toEqual([same]);
  });

  it("sugere pelo estabelecimento, depois pelo uso e por fim pela ordem do cadastro", () => {
    const categories = ["a", "b", "c", "d"].map(category);
    const history = [
      make({ description: "X", categoryId: "c" }),
      make({ description: "Y", categoryId: "c" }),
      make({ description: "Táxi", categoryId: "b" }),
      make({ description: "Z", categoryId: "d", type: "INCOME" }),
      make({ description: "W", categoryId: "apagada" }),
    ];
    const ids = (items: Category[]) => items.map(({ id }) => id);
    const suggest = createSuggester(categories, history, [], 3);
    expect(ids(suggest(make({ description: "TÁXI" })))).toEqual(["b", "c", "a"]);
    expect(ids(suggest(make({ description: "Novo" })))).toEqual(["c", "b", "a"]);
    expect(ids(suggest(make({ description: "Novo", type: "INCOME" })))).toEqual(["d", "a", "b"]);
  });

  it("escolha recente muda só o mesmo estabelecimento", () => {
    const categories = ["a", "b", "c"].map(category);
    const recent = [make({ description: "Loja", categoryId: "c" }), make({ description: "Loja", categoryId: "c" })];
    const suggest = createSuggester(categories, [make({ description: "X", categoryId: "b" })], recent);
    expect(suggest(make({ description: "loja" }))[0].id).toBe("c");
    expect(suggest(make({ description: "Outra" }))[0].id).toBe("b");
  });

  it("troca só a categoria e devolve os outros campos iguais", () => {
    const transaction = make({
      description: "Loja (2/3)", amount: -99.9, isInstallment: true, currentInstallment: 2, totalInstallments: 3,
      tags: '["casa"]', isFixed: true, isPrivate: true, date: "2026-03-01T00:00:00.000Z",
    });
    expect(categoryPayload(transaction, "a", null)).toEqual({
      description: "Loja (2/3)", amount: 99.9, date: "2026-03-01", type: "EXPENSE", origin: "Conta de teste",
      categoryId: "a", categoryTagId: null, isFixed: true, tags: '["casa"]', isInstallment: true,
      currentInstallment: 2, totalInstallments: 3, isPrivate: true,
    });
  });
});

describe("nome legível e compras sem nome", () => {
  it("mostra o nome legível e guarda a descrição do banco", () => {
    const item = make({ description: "Padaria Aurora - SAO PAULO BR" });
    expect(displayName(item)).toBe("Padaria Aurora");
    expect(item.description).toBe("Padaria Aurora - SAO PAULO BR");
  });

  it("compra provisória sem nome espera o banco e não entra na revisão", () => {
    const pending = [{ creditKind: null, sourceStatus: "PENDING", disposition: "created" }];
    const unnamed = { ...make({ description: "Compra a Vista sem Juros MasterCard" }), pluggyLinks: pending };
    expect(displayName(unnamed)).toBe("Compra no cartão, nome pendente");
    expect(awaitsBankName(unnamed)).toBe(true);
    expect(needsReview(unnamed)).toBe(false);
    expect(awaitsBankName({ ...unnamed, categoryId: "mercado" })).toBe(false);
    // Já confirmada e ainda sem nome: o nome pode nunca vir, então pede categoria.
    const posted = { ...unnamed, pluggyLinks: [{ creditKind: null, sourceStatus: "POSTED", disposition: "created" }] };
    expect(awaitsBankName(posted)).toBe(false);
    expect(needsReview(posted)).toBe(true);
    expect(needsReview(make({}))).toBe(true);
  });
});

describe("busca no histórico", () => {
  const history = [
    make({ amount: -30, date: "2026-03-05T15:00:00.000Z" }),
    make({ amount: -20, date: "2026-03-01T15:00:00.000Z" }),
    make({ amount: -0.1, date: "2025-12-20T15:00:00.000Z" }),
    make({ amount: 5, type: "INCOME", date: "2025-11-02T15:00:00.000Z" }),
  ];

  it("agrupa por mês, do mais recente ao mais antigo, com o total de cada um", () => {
    expect(groupByMonth(history, today).map(({ key, label, expense, days }) => [key, label, expense, days.length])).toEqual([
      ["2026-03", "Março de 2026", 50, 2],
      ["2025-12", "Dezembro de 2025", 0.1, 1],
      ["2025-11", "Novembro de 2025", 0, 1],
    ]);
  });

  it("resume total, quantidade, média por mês com gasto e meses sem buracos até hoje", () => {
    const summary = historySummary(history, today);
    expect(summary).toMatchObject({ expense: 50.1, income: 5, count: 4, monthsWithExpense: 2, averagePerMonth: 25.05 });
    expect(summary.months.map(({ month, year, value }) => [month, year, value])).toEqual([
      [11, 2025, 0], [12, 2025, 0.1], [1, 2026, 0], [2, 2026, 0], [3, 2026, 50],
    ]);
    // A soma das barras é o total.
    expect(summary.months.reduce((sum, { value }) => sum + value, 0)).toBeCloseTo(summary.expense, 2);
  });

  it("sem lançamentos não tem meses nem média", () => {
    expect(historySummary([], today)).toMatchObject({ count: 0, months: [], averagePerMonth: null });
  });
});
