import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { buildCashFlow, cashPeriod, type BankRecord } from "@/lib/cash-flow";
import { CashFlow } from "./CashFlow";

const period = cashPeriod(2025, 12);
const bank = (id: string, name: string) => ({
  id,
  name,
  syncFrom: period.start,
  updated: period.end,
  enabled: true,
  replacesAccountLinkId: null,
  itemId: "i-" + id,
});
const record = (overrides: Partial<BankRecord>): BankRecord => ({
  accountLinkId: "b",
  direction: "DEBIT",
  currencyCode: "BRL",
  type: null,
  transactionId: null,
  sourceAmountCents: 100,
  sourceDate: period.start,
  sourceDescription: "Pagamento bancário",
  disposition: "created",
  reasonCode: null,
  sourceStatus: "POSTED",
  investment: null,
  providerId: null,
  bill: null,
  ...overrides,
});

const data = buildCashFlow({
  period,
  banks: [bank("b", "Conta")],
  origins: ["Conta", "Conta PJ"],
  mirrors: [],
  calendar: [{ date: period.start, origin: "Cartão", cents: 500, description: "Mercado", card: true }],
  records: [
    record({
      sourceAmountCents: 301,
      disposition: "excluded",
      reasonCode: "bill_payment_debit",
      bill: { origin: "A & B", year: 2025, month: 11, confirmed: true },
    }),
  ],
  manual: [{ account: "Conta PJ", date: period.start, description: "Boleto", amount: 11, type: "EXPENSE" }],
});

const month = buildCashFlow({
  period,
  banks: [bank("b", "Conta")],
  origins: ["Conta", "Poupança", "Carteira"],
  mirrors: [],
  calendar: null,
  records: [
    record({ sourceDate: "2025-12-02", sourceAmountCents: 4590, sourceDescription: "IFD*RESTAURANTE EXEMPLO SAO PAULO BRA" }),
    record({ sourceDate: "2025-12-10", sourceAmountCents: 120000, sourceDescription: "ALUGUEL EXEMPLO" }),
    record({ sourceDate: "2025-12-20", sourceAmountCents: 890, sourceDescription: "PAYPAL *LOJA EXEMPLO LOS ANGELES USA" }),
    record({ sourceDate: "2025-12-20", sourceAmountCents: 500000, direction: "CREDIT", sourceDescription: "PIX RECEBIDO EMPRESA EXEMPLO" }),
    record({
      sourceDate: "2025-12-21",
      sourceAmountCents: 6700,
      sourceStatus: "PENDING",
      disposition: "pending",
      sourceDescription: "Compra a Vista sem Juros MasterCard",
    }),
  ],
  manual: [],
});

const titles = (root: HTMLElement) =>
  within(root)
    .getAllByRole("button")
    .map((button) => button.querySelector("span.truncate")?.textContent)
    .filter(Boolean);

it("abre composição, detalha a diferença e preserva o destino ao navegar", () => {
  render(<CashFlow data={data} filter="all" onFilter={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /^Saiu/ }));
  expect(within(screen.getByRole("dialog")).getByText("Pagamento bancário")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Fechar"));
  fireEvent.click(screen.getByRole("button", { name: /Por que/ }));
  expect(screen.getByRole("dialog")).toHaveTextContent("Mercado");
  expect(screen.getByRole("link", { name: /calendário/ })).toHaveAttribute("href", "/dashboard?month=12&year=2025");
  fireEvent.click(screen.getByLabelText("Fechar"));
  fireEvent.click(screen.getByRole("button", { name: /Pagamento bancário/ }));
  expect(screen.getByRole("link", { name: /novembro/ })).toHaveAttribute(
    "href",
    "/bills?month=11&year=2025&origin=A%20%26%20B"
  );
});

it("exibe a PJ manual sem total fictício e permite trocar a seleção", () => {
  const change = vi.fn();
  render(<CashFlow data={data} filter="pj" onFilter={change} />);
  expect(screen.getByText("Boleto")).toBeInTheDocument();
  expect(screen.getByText("Sem extrato confirmado no período")).toBeInTheDocument();
  expect(screen.queryByText("Pagamento bancário")).toBeNull();
  expect(screen.queryByText("Diferença no período")).toBeNull();
  fireEvent.change(screen.getByLabelText("Contas"), { target: { value: "pf" } });
  expect(change).toHaveBeenCalledWith("pf");
});

it("mostra entrou, saiu e diferença uma vez só, e diz até quando vai o extrato", () => {
  render(<CashFlow data={month} filter="all" onFilter={vi.fn()} />);
  const summary = screen.getByRole("region", { name: "Resumo do caixa" });
  expect(within(summary).getAllByText("Entrou")).toHaveLength(1);
  expect(within(summary).getAllByText("Saiu")).toHaveLength(1);
  expect(screen.getAllByText("Diferença no período")).toHaveLength(1);
  expect(summary).toHaveTextContent("Extrato do banco: Conta até 31/12.");
});

it("lista do dia mais recente para o mais antigo, com nomes legíveis", () => {
  render(<CashFlow data={month} filter="all" onFilter={vi.fn()} />);
  const days = screen.getAllByRole("region").filter((region) => /dezembro/.test(region.getAttribute("aria-label") ?? ""));
  expect(days.map((day) => day.getAttribute("aria-label"))).toEqual([
    "sábado, 20 de dezembro",
    "quarta-feira, 10 de dezembro",
    "terça-feira, 2 de dezembro",
  ]);
  expect(titles(days[0])).toEqual(["Pix Recebido Empresa Exemplo", "Loja Exemplo"]);
  expect(titles(days[2])).toEqual(["Restaurante Exemplo"]);
  const waiting = screen.getByRole("region", { name: "Aguardando o banco" });
  expect(titles(waiting)).toEqual(["Compra no cartão, nome pendente"]);
});

it("mostra o texto original do banco no detalhe", () => {
  render(<CashFlow data={month} filter="all" onFilter={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /Restaurante Exemplo/ }));
  expect(within(screen.getByRole("dialog")).getByText("No extrato: IFD*RESTAURANTE EXEMPLO SAO PAULO BRA")).toBeInTheDocument();
});

it("ordena pelos maiores valores quando pedido", () => {
  render(<CashFlow data={month} filter="all" onFilter={vi.fn()} />);
  fireEvent.click(screen.getByLabelText("Maiores valores"));
  const list = screen.getByRole("heading", { name: "Movimentos" }).closest("section") as HTMLElement;
  expect(titles(list)).toEqual(["Pix Recebido Empresa Exemplo", "Aluguel Exemplo", "Restaurante Exemplo", "Loja Exemplo"]);
  expect(screen.queryByRole("region", { name: "Aguardando o banco" })).toBeNull();
});

it("recolhe as contas sem extrato numa linha, sem destaque de alerta", () => {
  const { container } = render(<CashFlow data={month} filter="all" onFilter={vi.fn()} />);
  const summary = screen.getByText("2 contas sem extrato");
  expect(summary.closest("details")).not.toHaveAttribute("open");
  expect(container.querySelector(".text-warning")).toBeNull();
});

it("recolhe no fim os lançamentos fora dos totais", () => {
  render(<CashFlow data={data} filter="all" onFilter={vi.fn()} />);
  const summary = screen.getByText("1 lançamento fora dos totais");
  expect(summary.closest("details")).not.toHaveAttribute("open");
  expect(summary.closest("details")).toHaveTextContent("Registrado à mão, sem confirmação do banco");
});
