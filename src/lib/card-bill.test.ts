import { describe, expect, it } from "vitest";
import { billedCards } from "./card-bill";

const CARDS = ["Cartão Aurora", "Banco Norte Visa", "Banco Norte Master"];

describe("billedCards", () => {
  it.each([
    ["Fatura Aurora", ["Cartão Aurora"]],
    ["Fatura do cartão de crédito Aurora", ["Cartão Aurora"]],
    ["FATURA CARTAO AURORA", ["Cartão Aurora"]],
    ["Fatura Banco Norte Visa", ["Banco Norte Visa"]],
    ["Fatura Banco Norte", ["Banco Norte Visa", "Banco Norte Master"]],
  ])("%s é fatura de cartão da pessoa", (description, expected) => {
    expect(billedCards(description, CARDS)).toEqual(expected);
  });

  it.each([
    "Fatura de internet",
    "Fatura de energia",
    "Fatura Loja Sul",
    "Fatura internet Aurora",
    "Fatura",
    "Fatura do cartão",
    "Seguro Aurora",
    "Faturamento Aurora",
  ])("%s não é claramente fatura de um cartão da pessoa", (description) => {
    expect(billedCards(description, CARDS)).toEqual([]);
  });

  it("“Fatura do cartão” só é clara com um cartão", () => {
    expect(billedCards("Fatura do cartão", ["Cartão Aurora"])).toEqual(["Cartão Aurora"]);
    expect(billedCards("Fatura", ["Cartão Aurora"])).toEqual([]);
  });

  it.each([
    ["Pagamento Fatura - Cartão Aurora", ["Cartão Aurora"]],
    ["PAGTO FAT AURORA", ["Cartão Aurora"]],
    ["Pagamento fatura de internet", []],
    ["Saldo Anterior Fatura - Cartão Aurora", []],
    ["Fatura Aurora 2/3", []],
  ])("%s, como pagamento", (description, expected) => {
    expect(billedCards(description, CARDS)).toEqual(expected);
  });

  it("sem nome, vale o cartão em que foi lançada", () => {
    expect(billedCards("Pagamento de fatura", CARDS, "Cartão Aurora")).toEqual(["Cartão Aurora"]);
    expect(billedCards("Pagamento de fatura", CARDS, "Conta Sul")).toEqual([]);
    expect(billedCards("Fatura", CARDS, "Cartão Aurora")).toEqual([]);
  });

  it("operadora com nome parecido com o do cartão conta como telefonia, salvo se a descrição disser cartão", () => {
    expect(billedCards("Fatura Vivo", ["Vivo Visa"])).toEqual([]);
    expect(billedCards("Fatura cartão Vivo", ["Vivo Visa"])).toEqual(["Vivo Visa"]);
  });
});
