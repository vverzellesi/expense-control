import { describe, expect, it } from "vitest";
import { getMonthBoundaries } from "@/lib/date-utils";
import { buildSpendingLedger } from "@/lib/spending";
import { buildDaily } from "./daily";
import { payeeOf, unlinkedFixedPayments, type FixedCandidate, type FixedExpense } from "./fixed-payments";

const RENT: FixedExpense = { id: "aluguel", description: "IMOBILIARIA SOL (aluguel)", origin: "Extrato", categoryId: "moradia", defaultAmount: 2000 };
const THERAPY: FixedExpense = { id: "terapia", description: "CARLA (terapia)", origin: "Extrato", categoryId: "saude", defaultAmount: 800 };
const STREAMING: FixedExpense = { id: "video", description: "LUMEFLIX (vídeo)", origin: "Extrato", categoryId: "servicos", defaultAmount: 30 };
const CLUB: FixedExpense = { id: "clube", description: "MARKETZ (clube)", origin: "Cartão", categoryId: null, defaultAmount: 30 };

let next = 0;
const pay = (month: number, day: number, description: string, amount: number, changes: Partial<FixedCandidate> = {}): FixedCandidate => ({
  id: "t" + ++next, date: new Date(2026, month - 1, day, 12), amount: -amount, origin: "Extrato", categoryId: "saude", description, recurringExpenseId: null, ...changes,
});
const found = (recurrings: FixedExpense[], candidates: FixedCandidate[]) => {
  const ids = unlinkedFixedPayments(recurrings, candidates);
  return candidates.filter(({ id }) => ids.has(id)).map(({ date, amount }) => [date.getMonth() + 1, -amount]);
};

describe("fixas sem vínculo", () => {
  it("segundo Pix do mês para a mesma pessoa é da fixa, com qualquer valor", () => {
    expect(found([THERAPY], [
      pay(12, 9, "Pix enviado para CARLA SOUZA LIMA", 900, { recurringExpenseId: "terapia" }),
      pay(12, 23, "Pix enviado para CARLA SOUZA LIMA", 540),
      pay(10, 28, "CARLA SOUZA LIMA", 500),
      pay(12, 24, "Pix enviado para CARLA DIAS", 200),
      pay(12, 24, "CARLA SOUZA LIMA", 70, { categoryId: "lazer" }),
    ])).toEqual([[12, 540], [10, 500]]);
  });

  it("boleto do aluguel só com o nome do banco é reconhecido pela conta, categoria e valor", () => {
    const home = { categoryId: "moradia" };
    expect(found([RENT], [
      pay(11, 9, "Pagamento Boleto BANCO LUA S.A.", 2050, home),
      pay(12, 9, "Pagamento Boleto BANCO LUA S.A.", 1980, home),
      pay(12, 10, "Pagamento Boleto BANCO LUA S.A.", 300, home),
      pay(12, 11, "Loja de Móveis", 2000, home),
      pay(12, 12, "Pagamento Boleto BANCO LUA S.A.", 2000),
    ])).toEqual([[11, 2050], [12, 1980]]);
  });

  it("assinatura cobrada em outra conta conta pelo nome e valor próximo", () => {
    const card = { origin: "Cartão", categoryId: "servicos" };
    expect(found([STREAMING], [pay(12, 1, "LUMEFLIX SERVICOS   SAO PAULO   BRA", 31, card)])).toEqual([[12, 31]]);
    expect(found([STREAMING], [pay(12, 1, "LUMEFLIX SERVICOS   SAO PAULO   BRA", 90, card)])).toEqual([]);
  });

  it("compra na loja que também cobra assinatura continua no dia a dia", () => {
    const shop = { origin: "Cartão", categoryId: "compras" };
    const candidates = [10, 11, 12].map((month) => pay(month, 5, "MARKETZ", 30, shop));
    expect(found([CLUB], [...candidates, pay(12, 8, "MARKETZ", 250, shop)])).not.toContainEqual([12, 250]);
  });

  it("sem fixas cadastradas não tira nada", () => {
    expect(found([], [pay(12, 1, "CARLA SOUZA LIMA", 500)])).toEqual([]);
  });

  it("identifica quem recebeu sem cidade nem prefixo de pagamento", () => {
    expect(payeeOf("Pix enviado para CARLA SOUZA LIMA")).toBe("CARLA SOUZA LIMA");
    expect(payeeOf("EBN         *LUMEFLIX   Curitiba      BRA")).toBe("EBN*LUMEFLIX");
    expect(payeeOf("EC 12")).toBeNull();
  });

  it("saem só com o dia a dia ligado, inclusive das médias", () => {
    const transactions = [540, 25].map((amount, index) => ({
      id: ["pix", "padaria"][index], description: "Exemplo", amount: -amount, date: new Date(2026, 11, 23, 12), type: "EXPENSE", origin: "Extrato", categoryId: null,
    }));
    const build = (everyday: boolean) =>
      buildDaily(buildSpendingLedger({ transactions }).expenses, {
        period: getMonthBoundaries(2026, 12), now: new Date(2026, 11, 25, 12), dataStart: new Date(2026, 0, 1), fixedPayments: new Set(["pix"]),
        filters: { categoryId: null, merchant: null, origin: null, everyday },
      });
    expect([build(false).total, build(true).total]).toEqual([565, 25]);
    expect(build(true).stats.typical).toBe(25);
  });
});
