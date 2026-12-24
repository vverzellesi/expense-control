import { describe, expect, it } from "vitest";
import { isUnnamedCardPurchase, merchantLabel, UNNAMED_CARD_PURCHASE_LABEL } from "./merchant-display";
import { normalizeMerchant } from "./merchant-normalizer";

describe("merchantLabel", () => {
  it.each([
    ["PAYPAL *LOJA X LOS ANGELES USA", "Loja X"],
    ["IFD*RESTAURANTE Y SAO PAULO BRA", "Restaurante Y"],
    ["EMPORIO Z CAMPINAS BRA", "Emporio Z"],
    ["MP *LOJA EXEMPLO", "Loja Exemplo"],
    ["MERCADOPAGO*LOJA EXEMPLO", "Loja Exemplo"],
    ["PICPAY*CAFE EXEMPLO", "Cafe Exemplo"],
    ["ASAAS *ACADEMIA EXEMPLO", "Academia Exemplo"],
    ["HTM*CURSO EXEMPLO", "Curso Exemplo"],
    ["EBN*APP EXEMPLO", "App Exemplo"],
    ["DL *SERVICO EXEMPLO", "Servico Exemplo"],
    ["PAG*PADARIA EXEMPLO", "Padaria Exemplo"],
  ])("tira intermediador, cidade e país: %s", (raw, label) => {
    expect(merchantLabel(raw)).toBe(label);
  });

  it("tira telefone que vem antes do país", () => {
    expect(merchantLabel("PAYPAL *LOJAEXEMPLO 4029357733 USA")).toBe("Lojaexemplo");
  });

  it.each([
    ["LOJA EXEMPLO PARC 03/10", "Loja Exemplo"],
    ["LOJA EXEMPLO 3/12", "Loja Exemplo"],
    ["LOJA EXEMPLO PARCELA 2 DE 6 SAO PAULO BRA", "Loja Exemplo"],
  ])("tira o marcador de parcela: %s", (raw, label) => {
    expect(merchantLabel(raw)).toBe(label);
  });

  it("deixa conectores em minúsculas e preserva siglas e códigos", () => {
    expect(merchantLabel("CASA DAS PEDRAS DO BAIRRO")).toBe("Casa das Pedras do Bairro");
    expect(merchantLabel("POSTO GNV EXEMPLO SA")).toBe("Posto GNV Exemplo SA");
    expect(merchantLabel("CPFL ENERGIA")).toBe("CPFL Energia");
    expect(merchantLabel("LOJA C6 EXEMPLO")).toBe("Loja C6 Exemplo");
    expect(merchantLabel("COCA-COLA EXEMPLO")).toBe("Coca-Cola Exemplo");
    expect(merchantLabel("DROGARIA D'ESQUINA")).toBe("Drogaria D'Esquina");
  });

  it("mantém a cidade quando não há país no fim, porque pode ser parte do nome", () => {
    expect(merchantLabel("PADARIA SAO PAULO")).toBe("Padaria Sao Paulo");
  });

  it("só tira BR ou US do fim quando vem depois de uma cidade conhecida", () => {
    expect(merchantLabel("AUTO POSTO BR")).toBe("Auto Posto BR");
    expect(merchantLabel("LOJA EXEMPLO SAO PAULO BR")).toBe("Loja Exemplo");
  });

  it("não remove uma cidade que é o nome inteiro", () => {
    expect(merchantLabel("CAMPINAS BRA")).toBe("Campinas");
  });

  it("mantém cidade desconhecida em vez de adivinhar onde o nome termina", () => {
    expect(merchantLabel("MERCADO EXEMPLO CIDADEX BRA")).toBe("Mercado Exemplo Cidadex");
  });

  it.each(["Mercado do bairro", "Aluguel dezembro", "Pix enviado", "iFood", "Presente da Ana 2/3"])(
    "texto já legível volta igual: %s",
    (text) => {
      expect(merchantLabel(text)).toBe(text);
    }
  );

  it("tira intermediador mesmo em texto com minúsculas, sem mexer no resto", () => {
    expect(merchantLabel("PayPal *Loja Exemplo")).toBe("Loja Exemplo");
  });

  it("mostra só a marca conhecida quando o serviço vem depois do asterisco", () => {
    expect(merchantLabel("UBER *TRIP")).toBe("Uber");
    expect(merchantLabel("AMAZON *MARKETPLACE")).toBe("Amazon");
    expect(merchantLabel("UBER *TRIP HELP.UBER.COM BRA")).toBe("Uber");
  });

  it.each([
    ["LOJA*LOJA EXEMPLO CAMPINAS BRA", "Loja Exemplo"],
    ["SHOPEE*SHOPEE", "Shopee"],
    ["MERCADOLIVRE*MERCADOLI", "Mercadolivre"],
    ["MERCADO LIVRE*MERCADOLIVRE", "Mercadolivre"],
    ["LOJAEXEMPLO*LOJAEXEMPLO SAO PAULO BRA", "Lojaexemplo"],
  ])("mostra o nome da loja uma vez só quando ele se repete: %s", (raw, label) => {
    expect(merchantLabel(raw)).toBe(label);
  });

  it("mantém os dois lados do asterisco quando não são a mesma loja nem uma marca conhecida", () => {
    expect(merchantLabel("MARKETPLACE*VENDEDOR EXEMPLO")).toBe("Marketplace*Vendedor Exemplo");
    expect(merchantLabel("CASA*LOJA EXEMPLO")).toBe("Casa*Loja Exemplo");
  });

  it.each([
    ["IFD*12.345.678 FULANA EXEMPLO SAO PAULO BRA", "Fulana Exemplo"],
    ["12.345.678/0001-90 LOJA EXEMPLO", "Loja Exemplo"],
    ["12345678000190 LOJA EXEMPLO", "Loja Exemplo"],
    ["PAG*12345678 PADARIA EXEMPLO", "Padaria Exemplo"],
  ])("tira o CNPJ do começo quando sobra nome: %s", (raw, label) => {
    expect(merchantLabel(raw)).toBe(label);
  });

  it("mantém o CNPJ quando não sobra nome depois dele", () => {
    expect(merchantLabel("IFD*12.345.678")).toBe("IFD*12.345.678");
  });

  it.each([
    ["ASAAS *LOJA EXEMPLO LTDA RIO DE JANEIR BRA 3/6", "Loja Exemplo Ltda"],
    ["HTM*CURSO EXEMPLO CIDADEX BRA 2/6", "Curso Exemplo Cidadex"],
    ["LOJA EXEMPLO SAO PAULO BRA PARC 03/10", "Loja Exemplo"],
    ["LOJA EXEMPLO PARC 03/10 SAO PAULO BRA", "Loja Exemplo"],
  ])("tira a parcela que vem antes ou depois do país: %s", (raw, label) => {
    expect(merchantLabel(raw)).toBe(label);
  });

  it("compara os lados do asterisco depois de tirar cidade e país", () => {
    expect(merchantLabel("MERCADOLIVRE*MERCADOLI OSASCO BRA")).toBe("Mercadolivre");
  });

  it("tira a parcela colada no asterisco", () => {
    expect(merchantLabel("SEGURADORA SEGU*09 DE 10 SAO PAULO BRA")).toBe("Seguradora Segu");
  });

  it("mostra uma vez a primeira palavra repetida", () => {
    expect(merchantLabel("UBER UBER CASH SAO PAULO BRA")).toBe("Uber Cash");
    expect(merchantLabel("LOJA LOJA")).toBe("Loja Loja");
  });

  it.each([
    ["Pix enviado para CLINICA EXEMPLO E SAUDE LTDA", "Pix enviado para Clinica Exemplo e Saude Ltda"],
    ["Pix recebido de FULANA EXEMPLO", "Pix recebido de Fulana Exemplo"],
    ["Pagamento Boleto BANCO EXEMPLO S.A.", "Pagamento Boleto Banco Exemplo S.A."],
  ])("ajusta o nome em maiúsculas depois de um prefixo conhecido do banco: %s", (raw, label) => {
    expect(merchantLabel(raw)).toBe(label);
  });

  it.each([
    "Pix enviado para Ana",
    "Pix enviado para a ANA da padaria",
    "Transferência para FULANA EXEMPLO",
    "Pagamento do CONDOMINIO",
  ])("não mexe em texto com minúsculas fora dos prefixos conhecidos: %s", (text) => {
    expect(merchantLabel(text)).toBe(text);
  });

  it.each(["PAYPAL *", "IFD*", "PAYPAL *4029357733", "BRA", "SAO PAULO BRA", "12345"])("nunca devolve vazio: %j", (raw) => {
    expect(merchantLabel(raw).trim()).not.toBe("");
  });

  it("devolve o texto como veio quando está vazio", () => {
    expect(merchantLabel("")).toBe("");
  });

  it("junta espaços repetidos", () => {
    expect(merchantLabel("LOJA   EXEMPLO     SAO PAULO   BRA")).toBe("Loja Exemplo");
  });

  it("mostra a compra provisória sem nome", () => {
    expect(merchantLabel("Compra a Vista sem Juros MasterCard")).toBe(UNNAMED_CARD_PURCHASE_LABEL);
    expect(UNNAMED_CARD_PURCHASE_LABEL).toBe("Compra no cartão sem nome");
  });

  it("não muda normalizeMerchant, que continua alimentando regras e agrupamentos", () => {
    expect(normalizeMerchant("IFD*RESTAURANTE Y SAO PAULO BRA")).toBe("Restaurante Y Sao Paulo Bra");
  });
});

describe("isUnnamedCardPurchase", () => {
  it.each([
    "Compra a Vista sem Juros MasterCard",
    "COMPRA A VISTA SEM JUROS VISA",
    "Compra à vista sem juros Elo",
    "Compra a vista",
    "Compra Parcelada sem Juros Mastercard",
    "Compra no crédito Visa",
    "Compra no cartão Mastercard",
    "  Compra a Vista   sem Juros  MasterCard ",
  ])("reconhece o texto genérico da bandeira: %s", (text) => {
    expect(isUnnamedCardPurchase(text)).toBe(true);
  });

  it.each([
    "Compra",
    "Compra Loja Exemplo",
    "Compra a Vista Loja Exemplo",
    "Mercado Exemplo",
    "MASTERCARD",
    "Pix enviado",
    "",
  ])("não confunde com lançamento que tem nome: %j", (text) => {
    expect(isUnnamedCardPurchase(text)).toBe(false);
  });
});
