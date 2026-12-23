import { describe, expect, it } from "vitest";
import { parseStatementDocument } from "./statement-document";

const page = "Resumo da fatura em R$ Total da fatura anterior 1.000,00 Pagamento efetuado em 10/11/2026 -1.000,00 " +
  "Saldo financiado 0,00 Lan ça mentos atuais 400,00 Total desta fatura 400,00 Vencimento: 10/12/2026";
describe("Leitura local do resumo da fatura", () => {
  it("usa o resumo do documento e preserva o mês de vencimento", () => {
    expect(parseStatementDocument(page)).toEqual({
      dueDate: "2026-12-10", previous: 100000, payments: -100000, carried: 0, activity: 40000, total: 40000,
    });
  });
  it("trata o pagamento antecipado sem perder as compras", () => {
    const prepaid = page.replace("Pagamento efetuado em 10/11/2026 -1.000,00", "Pagamentos efetuados -1.400,00")
      .replace("financiado 0,00", "financiado -400,00").replace("fatura 400,00", "fatura 0,00");
    expect(parseStatementDocument(prepaid)).toMatchObject({ total: 0, activity: 40000, carried: -40000 });
  });
  it.each(["", page + page, page.replace("10/12", "31/02"), page.replace("atuais 400", "atuais 500"),
    page.replace("-1.000", "-1.200"), page.replace("Saldo financiado", "Tarifas")])("recusa resumo incompleto ou inconsistente", (s) => {
    expect(parseStatementDocument(s)).toBeNull();
  });
});
