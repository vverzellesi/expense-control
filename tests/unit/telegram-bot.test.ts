// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Row } from "../mocks/memory-db";

/**
 * Conversa inteira com o bot: entra o update do Telegram, sai o que iria para a API deles. O
 * banco é o arquivo em memória que aplica os filtros de verdade.
 */

const { db } = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
}));

vi.mock("@/lib/db", async () => ({ default: (await import("../mocks/memory-db")).createMemoryPrisma(db) }));
vi.mock("@/lib/auth-utils", async () => {
  const { NextResponse } = await import("next/server");
  return {
    getAuthContext: vi.fn(async () => ({ userId: "user-1", spaceId: null, permissions: null, ownerFilter: { userId: "user-1" } })),
    unauthorizedResponse: () => NextResponse.json({}, { status: 401 }),
    forbiddenResponse: () => NextResponse.json({}, { status: 403 }),
    handleApiError: (error: unknown) => {
      throw error;
    },
  };
});
const { cards } = vi.hoisted(() => ({ cards: { lines: [] as unknown[], fail: false } }));
vi.mock("@/lib/card-statements/data", () => ({
  loadCardLines: vi.fn(async () => {
    if (cards.fail) throw new Error("fatura indisponível");
    return cards.lines;
  }),
  loadStatements: vi.fn(async (_ctx: unknown, _year: number | null, _month: number | null, origin: string) => ({
    cards: [origin], origin, shared: false, reason: "missing", statement: null, period: { year: 2027, month: 1 },
  })),
}));

import { GET as monthRoute } from "@/app/api/spending/month/route";
import { GET as summaryRoute } from "@/app/api/summary/route";
import { invalidateRulesCache } from "@/lib/categorizer";
import { handleUpdate } from "@/lib/telegram/bot";
import { sendDailySummaries } from "@/lib/telegram/daily";

const CHAT = 111;
const OTHER_CHAT = 222;
const noon = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12);
const category = (id: string, name: string, userId = "user-1") => ({ id, name, color: "#111111", userId, spaceId: null });

interface Call {
  method: string;
  body: { chat_id?: number; message_id?: number; text?: string; reply_markup?: { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> } };
}
let calls: Call[] = [];
let respond: (call: Call) => unknown = () => ({ ok: true, result: { message_id: 900 } });

const texts = () => calls.filter(({ method }) => method === "sendMessage" || method === "editMessageText");
const last = () => texts()[texts().length - 1];
/** Texto sem marcação e com espaço comum depois de R$. */
const plain = (call = last()) => (call?.body.text ?? "").replace(/<\/?[bi]>/g, "").replace(/\u00a0/g, " ");
const buttons = (call = last()) => (call?.body.reply_markup?.inline_keyboard ?? []).flat();
const find = (text: string) => {
  const found = buttons().find((button) => button.text.includes(text));
  if (!found) throw new Error(`botão não encontrado: ${text} em ${buttons().map((button) => button.text).join(" | ")}`);
  return found.callback_data;
};

let updateId = 0;
async function say(text: string, chatId = CHAT, type = "private") {
  calls = [];
  await handleUpdate({ update_id: ++updateId, message: { message_id: 1, chat: { id: chatId, type }, from: { id: chatId, first_name: "Pessoa" }, date: 0, text } });
}
async function tap(data: string, { chatId = CHAT, from = chatId, type = "private" } = {}) {
  calls = [];
  await handleUpdate({ update_id: ++updateId, callback_query: { id: "q", from: { id: from, first_name: "Pessoa" }, data, message: { message_id: 50, chat: { id: chatId, type }, date: 0 } } });
}
const toast = () => (calls.find(({ method }) => method === "answerCallbackQuery")?.body as { text?: string } | undefined)?.text;

function add(overrides: Row = {}): Row {
  const categoryId = "categoryId" in overrides ? overrides.categoryId : "mercado";
  const row = {
    id: `t${db.transaction.length + 1}`, description: "Loja Exemplo", amount: -100, date: noon(2026, 12, 10), type: "EXPENSE",
    origin: "Conta Exemplo", isFixed: false, isInstallment: false, installmentId: null, currentInstallment: null, totalInstallments: null,
    recurringExpenseId: null, installment: null, investmentTransaction: null, pluggyLinks: [], deletedAt: null, isPrivate: false,
    createdByUserId: null, userId: "user-1", spaceId: null, createdAt: new Date("2026-12-01T12:00:00Z"), updatedAt: new Date("2026-12-01T12:00:00Z"),
    ...overrides, categoryId, category: db.category.find(({ id }) => id === categoryId) ?? null,
  };
  db.transaction.push(row);
  return row;
}

const saved = () => db.transaction.filter(({ origin }) => origin === "Telegram");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // Quinta-feira, 24/12/2026, 15h em São Paulo.
  vi.setSystemTime(new Date("2026-12-24T18:00:00Z"));
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "token-de-teste");
  invalidateRulesCache();
  calls = [];
  cards.lines = [];
  cards.fail = false;
  respond = () => ({ ok: true, result: { message_id: 900 } });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
    const call = { method: url.split("/").pop()!, body: JSON.parse(init.body) };
    calls.push(call);
    return { ok: true, json: async () => respond(call) };
  }));
  for (const name of ["transaction", "billPayment", "installment", "recurringExpense", "origin", "settings", "telegramPendingImport", "pluggyAccountLink"]) db[name] = [];
  db.category = [category("mercado", "Mercado"), category("lazer", "Lazer"), category("transporte", "Transporte"), category("saude", "Saúde"), category("alheia", "Alheia", "user-2")];
  db.categoryRule = [{ id: "r1", keyword: "UBER", categoryId: "transporte", category: db.category[2], userId: "user-1" }];
  db.budget = [
    { id: "b1", categoryId: "mercado", amount: 1200, isActive: true, userId: "user-1", spaceId: null, category: { name: "Mercado", color: "#111111" } },
    { id: "b2", categoryId: "lazer", amount: 400, isActive: true, userId: "user-1", spaceId: null, category: { name: "Lazer", color: "#111111" } },
  ];
  db.telegramLink = [{ id: "l1", chatId: String(CHAT), userId: "user-1" }, { id: "l2", chatId: String(OTHER_CHAT), userId: "user-2" }];
});

afterEach(() => {
  // Nenhuma resposta pode sair com HTML quebrado, texto longo demais ou botão acima do limite.
  for (const call of texts()) {
    expect((call.body.text ?? "").length).toBeLessThanOrEqual(4096);
    expect((call.body.text ?? "").replace(/<\/?[bi]>|&(?:amp|lt|gt);/g, "")).not.toMatch(/[<>&]/);
    for (const { callback_data } of buttons(call)) expect(Buffer.byteLength(callback_data)).toBeLessThanOrEqual(64);
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("orçamento", () => {
  beforeEach(() => {
    add({ description: "Assaí", amount: -500, date: noon(2026, 12, 5) });
    add({ description: "Carrefour", amount: -60, date: noon(2026, 12, 23), pluggyLinks: [{ creditKind: null, sourceStatus: "PENDING", disposition: "created" }] });
    add({ description: "Estorno Assaí", amount: 40, type: "INCOME", date: noon(2026, 12, 12) });
    add({ description: "Compra parcelada", amount: -90, date: noon(2026, 12, 28), isInstallment: true, currentInstallment: 2, totalInstallments: 3 });
    add({ description: "Assaí", amount: -700, date: noon(2026, 11, 10) });
    add({ description: "Assaí", amount: -300, date: noon(2026, 11, 28) });
    add({ description: "Cinema", amount: -445, categoryId: "lazer", date: noon(2026, 12, 20) });
    add({ description: "Aplicação", amount: -999, investmentTransaction: { id: "i1" } });
    add({ description: "Outra pessoa", amount: -999, userId: "user-2" });
    add({ description: "Do espaço", amount: -999, spaceId: "space-1" });
  });

  it("responde quanto resta na categoria, já sem o que está agendado", async () => {
    await say("quanto eu ainda tenho de orçamento pra mercado?");
    // 1200 − (500 + 60 − 40) − 90
    expect(plain()).toContain("Mercado, dezembro");
    expect(plain()).toContain("Restam R$ 590,00 de R$ 1.200,00");
    expect(plain()).toContain("Gasto até hoje: R$ 520,00 (R$ 60,00 a confirmar no cartão)");
    expect(plain()).toContain("Agendado até 31/12: R$ 90,00");
    expect(plain()).toContain("Dá R$ 73,75 por dia");
    expect(plain()).toContain("R$ 180,00 a menos que em novembro, até o dia 24");
    expect(plain()).toMatch(/23\/12 Carrefour R\$ 60,00/);
  });

  it("diz os mesmos números da Visão do mês e do resumo do app", async () => {
    // O bot é sempre pessoal. /api/summary soma também o que a pessoa lançou em espaços.
    db.transaction = db.transaction.filter(({ spaceId }) => spaceId === null);
    const request = () => new NextRequest("http://localhost/api?month=12&year=2026");
    const month = await (await monthRoute(request())).json();
    const summary = await (await summaryRoute(request())).json();
    const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
    for (const name of ["Mercado", "Lazer"]) {
      const toDate = month.extras.budgets.find((budget: { categoryName: string }) => budget.categoryName === name);
      const wholeMonth = summary.allBudgets.find((budget: { categoryName: string }) => budget.categoryName === name);
      await say(name.toLowerCase());
      expect(plain()).toContain(`Gasto até hoje: ${money(toDate.spent)}`);
      const available = wholeMonth.budgetAmount - wholeMonth.spent;
      expect(plain()).toContain(available >= 0 ? `Restam ${money(available)}` : `Passou ${money(-available)}`);
    }
    await say("/menu");
    expect(plain()).toContain(`Gasto: ${money(month.totals.expense)}`);
    expect(plain()).toContain(`${money(Math.abs(month.comparison.expense.difference))} a ${month.comparison.expense.difference > 0 ? "mais" : "menos"} que em novembro`);
  });

  it("lista os orçamentos com os estourados primeiro e abre a categoria na mesma mensagem", async () => {
    await say("/orcamento");
    expect(plain()).toContain("Livre: R$ 590,00");
    expect(plain()).toContain("Acima do limite: R$ 45,00 em 1 categoria");
    expect(plain().indexOf("Lazer")).toBeLessThan(plain().indexOf("Mercado"));
    await tap(find("Mercado"));
    expect(last().method).toBe("editMessageText");
    expect(plain()).toContain("Restam R$ 590,00");
    await tap(find("Novembro"));
    expect(plain()).toContain("Mercado, novembro");
    expect(plain()).toContain("Gasto no mês: R$ 1.000,00");
  });

  it("simula uma compra sem gravar nada", async () => {
    const before = db.transaction.length;
    await say("posso gastar 200 em mercado?");
    expect(plain()).toContain("Cabe em Mercado");
    expect(plain()).toContain("sobram R$ 390,00 para 8 dias");
    await say("posso gastar 200,00 em lazer?");
    expect(plain()).toContain("Passa do limite de Lazer");
    expect(plain()).toContain("ficaria R$ 245,00 acima");
    await say("tenis de 400 cabe?");
    expect(plain()).toContain("R$ 400,00 em qual categoria?");
    await tap(find("Mercado"));
    expect(plain()).toContain("sobram R$ 190,00");
    expect(db.transaction).toHaveLength(before);
    expect(db.telegramPendingImport).toHaveLength(0);
  });

  it("continua a conversa com a categoria ou o período que faltou", async () => {
    await say("quanto gastei em mercado mês passado");
    expect(plain()).toContain("Mercado, novembro");
    await say("e lazer?");
    expect(plain()).toContain("Lazer, novembro");
    await say("quanto tenho pra lazer?");
    await say("e mercado?");
    expect(plain()).toContain("Mercado, dezembro");
    await say("e mês passado?");
    expect(plain()).toContain("Mercado, novembro");
  });
});

describe("menu", () => {
  it("traz a situação do mês, a atenção e a próxima fatura", async () => {
    add({ amount: -1100 });
    add({ description: "Show", amount: -445, categoryId: "lazer" });
    add({ description: "Sem nome", amount: -30, categoryId: null });
    db.pluggyAccountLink.push({ id: "p1", userId: "user-1", enabled: true, lastSuccessfulSyncAt: new Date("2026-12-24T10:02:00Z") });
    cards.lines = [{ name: "Cartão Exemplo", inUse: true, creditLimit: null, rates: {}, bill: { period: { month: 1, year: 2027 }, status: "open", source: "estimate", totalCents: 194000, closingDate: "2026-12-28", dueDate: "2027-01-05" } }];
    await say("oi");
    expect(plain()).toContain("Dezembro até hoje");
    expect(plain()).toContain("Gasto: R$ 1.575,00");
    expect(plain()).toContain("🔴 Lazer passou R$ 45,00");
    expect(plain()).toContain("🟡 Mercado: restam R$ 100,00");
    expect(plain()).toContain("💳 Exemplo: R$ 1.940,00 até agora, vence 05/01");
    expect(plain()).toContain("Banco atualizado hoje às 7h02");
    expect(buttons().map(({ text }) => text)).toContain("❓ Sem categoria (1 no mês)");
  });

  it("registra os comandos uma vez por instância e tenta de novo se falhar", async () => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { handleUpdate: fresh } = await import("@/lib/telegram/bot");
    const menu = () => fresh({ update_id: 1, message: { message_id: 1, chat: { id: CHAT, type: "private" }, date: 0, text: "/menu" } });
    const registered = () => calls.filter(({ method }) => method === "setMyCommands").length;
    respond = ({ method }) => ({ ok: method !== "setMyCommands" });
    await menu();
    respond = () => ({ ok: true });
    await menu();
    await menu();
    expect(registered()).toBe(2);
  });

  it("funciona sem limite, sem dados e com a fatura indisponível", async () => {
    cards.fail = true;
    await say("/menu", OTHER_CHAT);
    expect(plain()).toContain("Nenhum gasto ainda.");
    expect(plain()).toContain("Você ainda não definiu limites");
  });
});

describe("gastos e lançamentos", () => {
  it("soma o estabelecimento no período pedido", async () => {
    add({ description: "UBER *TRIP", amount: -23.5, categoryId: "transporte", date: noon(2026, 11, 3) });
    add({ description: "UBER *TRIP", amount: -30, categoryId: "transporte", date: noon(2026, 11, 20) });
    await say("quanto gastei com uber em novembro?");
    expect(plain()).toContain("“uber”, novembro");
    expect(plain()).toContain("R$ 53,50 em 2 compras");
    await say("quanto gastei com uber?");
    expect(plain()).toContain("Nenhum gasto com “uber” em: dezembro.");
    expect(plain()).toContain("Nos últimos 12 meses: R$ 53,50");
  });

  it("fim de semana não é comparado com os dias úteis de antes", async () => {
    add({ description: "Antes", amount: -50, date: noon(2026, 12, 18) });
    add({ description: "Sábado", amount: -70, date: noon(2026, 12, 19) });
    await say("quanto gastei no fim de semana");
    expect(plain()).toContain("R$ 70,00 em 1 compra");
    expect(plain()).not.toContain("a mais que");
  });

  it("não confunde 99 com outro número", async () => {
    add({ description: "99 POP", amount: -18 });
    add({ description: "Loja 1999", amount: -500 });
    await say("99");
    expect(plain()).toContain("R$ 18,00 em 1 compra");
  });

  it("últimos lançamentos não mostram parcelas futuras nem de outra pessoa", async () => {
    add({ description: "Parcela futura", date: noon(2027, 1, 10) });
    add({ description: "Compra de hoje", date: noon(2026, 12, 24) });
    add({ description: "Transferência recebida", type: "TRANSFER", amount: 70, date: noon(2026, 12, 23) });
    add({ description: "Alheia", userId: "user-2" });
    await say("ultimas compras");
    expect(plain()).toContain("Compra de hoje");
    expect(plain()).toContain("+R$ 70,00 · Transferência");
    expect(plain()).not.toContain("Parcela futura");
    expect(plain()).not.toContain("Alheia");
  });

  it("lista a partir de um valor e soma os últimos meses", async () => {
    add({ description: "Loja Cara", amount: -300, date: noon(2026, 12, 1) });
    add({ description: "Loja Barata", amount: -20, date: noon(2026, 10, 1) });
    add({ description: "Salário Exemplo", amount: 5000, type: "INCOME", date: noon(2026, 12, 2) });
    await say("as 3 maiores compras do mês");
    expect(plain()).toContain("Loja Cara");
    expect(plain()).not.toContain("Loja Barata");
    await say("gastos acima de 100");
    expect(plain()).toContain("Loja Cara");
    expect(plain()).not.toContain("Salário");
    expect(plain()).not.toContain("Loja Barata");
    await say("quanto gastei com loja nos últimos 3 meses?");
    expect(plain()).toContain("R$ 320,00 em 2 compras");
  });

  it("procura pelo valor", async () => {
    add({ description: "Pix enviado para Fulano", amount: -45.9 });
    add({ description: "Pix enviado para Fulano", amount: -50 });
    await say("cade o pix de 45,90");
    expect(plain()).toContain("R$ 45,90");
    expect(plain()).not.toContain("R$ 50,00");
  });

  it("escapa o que vem do banco", async () => {
    add({ description: "Loja <b>A&B</b> Exemplo", amount: -10 });
    await say("ultimas");
    await say("/ultimas");
    expect(last().body.text).toContain("&lt;");
  });
});

describe("lançamento", () => {
  it("grava uma vez com dois toques ao mesmo tempo e permite desfazer", async () => {
    await say("uber 23");
    expect(plain()).toContain("Nova despesa");
    expect(plain()).toContain("Transporte");
    expect(saved()).toHaveLength(0);
    const confirm = find("Confirmar");
    calls = [];
    const update = () => handleUpdate({ update_id: 1, callback_query: { id: "q", from: { id: CHAT, first_name: "P" }, data: confirm, message: { message_id: 50, chat: { id: CHAT, type: "private" }, date: 0 } } });
    await Promise.all([update(), update()]);
    expect(saved()).toHaveLength(1);
    expect(saved()[0]).toMatchObject({ description: "Uber", amount: -23, type: "EXPENSE", categoryId: "transporte", categorySource: "rule" });
    // O segundo toque não troca o sucesso por erro.
    expect(texts()).toHaveLength(1);
    expect(plain()).toContain("Despesa registrada");

    Object.assign(saved()[0], { createdAt: new Date() });
    await tap(find("Desfazer"));
    expect(saved()[0].deletedAt).toBeInstanceOf(Date);
    expect(plain()).toContain("Desfeito");
  });

  it("mostra o efeito no orçamento e oferece a consulta quando o nome é de categoria", async () => {
    add({ amount: -1000 });
    db.categoryRule.push({ id: "r2", keyword: "MERCADO", categoryId: "mercado", category: db.category[0], userId: "user-1" });
    await say("mercado 250");
    expect(plain()).toContain("Com esta despesa, Mercado passa R$ 50,00 do limite de R$ 1.200,00");
    await tap(find("Era uma consulta"));
    expect(plain()).toContain("Restam R$ 200,00");
    expect(db.telegramPendingImport).toHaveLength(0);
    expect(saved()).toHaveLength(0);
  });

  it("pergunta o valor quando há dois números e troca despesa por receita", async () => {
    await say("gastei 80 em 2 pizzas");
    expect(plain()).toBe("Qual é o valor?");
    const pending = String(db.telegramPendingImport[0].id);
    await tap(`confirm:${pending}`);
    expect(toast()).toBe("Escolha o valor primeiro.");
    expect(saved()).toHaveLength(0);
    await tap(`amt:${pending}:0`);
    expect(plain()).toContain("2 pizzas");
    expect(plain()).toContain("R$ 80,00");
    await tap(find("É receita"));
    expect(plain()).toContain("Nova receita");
    await tap(find("É despesa"));
    await tap(find("Confirmar"));
    expect(saved()).toHaveLength(1);
    expect(saved()[0]).toMatchObject({ description: "2 pizzas", amount: -80, type: "EXPENSE" });
  });

  it("ignora regra de categoria criada em espaço compartilhado", async () => {
    db.category.push({ ...category("mercado-casa", "Mercado"), spaceId: "space-1" });
    db.categoryRule.push({ id: "r3", keyword: "ASSAI", categoryId: "mercado-casa", category: db.category[5], userId: "user-1", spaceId: "space-1" });
    await say("assai 80");
    expect(plain()).toContain("Sem categoria");
    await say("quanto tenho pra assai?");
    expect(plain()).not.toContain("Categoria não encontrada");
  });

  it("depois das 21h ainda é o mesmo dia", async () => {
    vi.setSystemTime(new Date("2026-12-25T01:30:00Z"));
    await say("lanche 15");
    await tap(find("Confirmar"));
    expect((saved()[0].date as Date).getDate()).toBe(24);
  });

  it("avisa quando o banco já trouxe a compra", async () => {
    add({ description: "UBER *TRIP", amount: -23, date: noon(2026, 12, 22), pluggyLinks: [{ creditKind: null, sourceStatus: "POSTED", disposition: "created" }] });
    await say("uber 23");
    expect(plain()).toContain("O banco já trouxe Uber, R$ 23,00, em 22/12");
  });

  it("compra igual no mesmo dia pede confirmação, sem bloquear", async () => {
    add({ description: "Onibus", amount: -5, date: noon(2026, 12, 24) });
    await say("onibus 5");
    await tap(find("Confirmar"));
    expect(plain()).toContain("Já existe um lançamento igual");
    await tap(find("Lançar mesmo assim"));
    expect(saved()).toHaveLength(1);
  });

  it("receita entra positiva e troca de categoria marca a escolha como manual", async () => {
    await say("recebi 500 do freela");
    expect(plain()).toContain("Nova receita");
    await tap(find("Categoria"));
    expect(buttons().map(({ text }) => text)).not.toContain("Alheia");
    await tap(find("Lazer"));
    await tap(find("Confirmar"));
    expect(saved()[0]).toMatchObject({ amount: 500, type: "INCOME", categoryId: "lazer", categorySource: "manual" });
  });

  it("cancelar apaga a pendência e o botão antigo não grava mais", async () => {
    await say("uber 23");
    const confirm = find("Confirmar");
    await tap(find("Cancelar"));
    expect(plain()).toContain("Nada foi gravado");
    await tap(confirm);
    expect(saved()).toHaveLength(0);
    expect(texts()).toHaveLength(0);
    expect(toast()).toContain("já foi processado");
  });

  it("pagamento de fatura e compra parcelada não viram despesa", async () => {
    db.origin.push({ id: "o1", name: "Cartão Exemplo", type: "CREDIT_CARD", userId: "user-1", spaceId: null });
    await say("paguei a fatura do exemplo 1200");
    expect(plain()).toContain("as compras do cartão já contam");
    await say("tenis 3x 120");
    expect(plain()).toContain("Compra parcelada");
    expect(db.telegramPendingImport).toHaveLength(0);
  });
});

describe("sem categoria", () => {
  it("categoriza uma por vez, sugere pelo histórico e repete nas iguais", async () => {
    add({ description: "Padaria Exemplo", amount: -10, categoryId: "lazer", date: noon(2026, 10, 1) });
    add({ id: "a", description: "Padaria Exemplo", amount: -12, categoryId: null, date: noon(2026, 12, 20) });
    add({ id: "b", description: "Padaria Exemplo", amount: -14, categoryId: null, date: noon(2026, 11, 20) });
    add({ id: "c", description: "Outra Loja", amount: -99, categoryId: null, date: noon(2026, 12, 1) });
    add({ id: "d", description: "Futura", amount: -99, categoryId: null, date: noon(2027, 1, 1) });
    await say("/semcategoria");
    expect(plain()).toContain("(1 de 3)");
    expect(plain()).toContain("Padaria Exemplo");
    expect(buttons()[0].text).toBe("Lazer");
    await tap(buttons()[0].callback_data);
    expect(plain()).toContain("Há mais 1 despesa de Padaria Exemplo");
    await tap(find("mais 1"));
    expect(db.transaction.filter(({ id }) => id === "a" || id === "b")).toEqual([
      expect.objectContaining({ categoryId: "lazer", categorySource: "manual" }),
      expect.objectContaining({ categoryId: "lazer", categorySource: "manual" }),
    ]);
    expect(plain()).toContain("Outra Loja");
    await tap(find("Pular"));
    expect(plain()).toContain("Fim da lista. 1 despesa continua sem categoria.");
  });
});

describe("segurança", () => {
  it("não responde dados em grupo nem a outra pessoa que aperta o botão", async () => {
    add({ description: "Segredo", amount: -77 });
    db.telegramLink.push({ id: "l3", chatId: "-5", userId: "user-1" });
    await say("/menu", -5, "group");
    expect(plain()).toContain("conversa privada");
    await say("ultimas", -5, "group");
    expect(calls).toHaveLength(0);
    await tap("txns:0", { chatId: -5, from: CHAT, type: "group" });
    expect(calls).toHaveLength(0);
    await tap("txns:0", { from: 999 });
    expect(calls).toHaveLength(0);
  });

  it("botão com id de outra pessoa não lê nem altera", async () => {
    const foreign = add({ id: "x1", description: "Segredo", amount: -77, categoryId: null, userId: "user-2", origin: "Telegram", createdAt: new Date() });
    db.telegramPendingImport.push({ id: "p9", userId: "user-2", chatId: String(OTHER_CHAT), payload: JSON.stringify({ description: "Segredo", amount: 77, date: new Date().toISOString(), categoryId: null, categoryName: "Sem categoria" }), origin: "Telegram", expiresAt: new Date("2027-01-01") });
    for (const data of [
      "confirm:p9", "force:p9", "kind:p9:INCOME", "amt:p9:0", "cancel:p9", "change_cat:p9", "set_cat:p9:mercado", "csv_confirm:p9", "phcf:p9", "phcc:p9", "phrv:p9:0", "phtg:p9:0:1",
      "undo:x1", "rc:x1", "rs:x1:mercado", "uc:x1:mercado", "us:x1", "um:x1", "ua:x1", "bud:alheia", "cat:alheia:202612", "cl:alheia:202612:0", "aff:100:alheia", "bill:o9",
    ]) {
      await tap(data);
      expect(calls.map(({ body }) => body.text ?? "").join(), data).not.toMatch(/Segredo|Alheia/);
    }
    expect(foreign).toMatchObject({ categoryId: null, deletedAt: null });
    expect(db.telegramPendingImport).toHaveLength(1);
    expect(db.transaction).toHaveLength(1);
  });

  it("erro responde à pessoa e não leva dados para o log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const rows = db.budget;
    Object.defineProperty(db, "budget", { configurable: true, get: () => { throw new Error("valor 1234 da Loja Secreta"); } });
    await say("/orcamento");
    Object.defineProperty(db, "budget", { configurable: true, writable: true, enumerable: true, value: rows });
    expect(plain()).toContain("Não consegui responder agora");
    expect(JSON.stringify(log.mock.calls)).not.toContain("Secreta");
  });

  it("comando desconhecido não vira despesa e chat sem vínculo não consulta", async () => {
    await say("/qualquer 45,90");
    expect(plain()).toContain("Não entendi");
    expect(db.telegramPendingImport).toHaveLength(0);
    await say("/menu", 333);
    expect(plain()).toContain("Conta não vinculada");
  });

  it("áudio recebe uma orientação", async () => {
    await handleUpdate({ update_id: 1, message: { message_id: 1, chat: { id: CHAT, type: "private" }, date: 0, voice: {} } as never });
    expect(plain()).toContain("Por enquanto entendo texto");
  });

  it("mensagem que não pode mais ser editada vira uma nova", async () => {
    respond = ({ method }) => (method === "editMessageText" ? { ok: false, error_code: 400, description: "Bad Request: message can't be edited" } : { ok: true });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await tap("menu:0");
    expect(last().method).toBe("sendMessage");
  });
});

describe("resumo diário", () => {
  it("fica desligado por padrão, e ligado envia uma vez por dia", async () => {
    await sendDailySummaries();
    expect(calls).toHaveLength(0);
    await say("/resumodiario");
    expect(plain()).toContain("Resumo diário desligado");
    await tap(find("Ligar"));
    expect(plain()).toContain("Resumo diário ligado");

    calls = [];
    await Promise.all([sendDailySummaries(), sendDailySummaries()]);
    await sendDailySummaries();
    expect(texts()).toHaveLength(1);
    expect(texts()[0].body.chat_id).toBe(CHAT);
    expect(plain()).toContain("Dezembro até hoje");

    vi.setSystemTime(new Date("2026-12-25T10:00:00Z"));
    calls = [];
    await sendDailySummaries();
    expect(texts()).toHaveLength(1);
    await tap("day:off");
    vi.setSystemTime(new Date("2026-12-26T10:00:00Z"));
    calls = [];
    await sendDailySummaries();
    expect(calls).toHaveLength(0);
  });
});
