import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { forecastBills } from "@/lib/bill-forecast";
import { BillForecast } from ".";

const card = { cardId: "a", cardName: "Horizonte" };
it("troca de vencimento e abre o detalhe sem misturar a estimativa", () => {
  const bills = forecastBills({
    ...card,
    historyCents: [20000, 20000, 20000],
    cycles: [
      {
        start: "2026-12-16",
        closing: "2027-01-15",
        due: "2027-01-22",
        entries: [{ description: "Livro", date: "2027-01-01", cents: 3000, newPurchase: true }],
        carry: { cents: 10000 },
      },
      { start: "2027-01-16", closing: "2027-02-15", due: "2027-02-22", entries: [] },
    ],
  });
  const { rerender } = render(<BillForecast {...card} bills={bills} />);
  expect(screen.getByText("Vencimento previsto em 22 de janeiro")).toBeVisible();
  expect(screen.getByText(/Juros fora/)).toBeVisible();
  fireEvent.click(screen.getByText("Saldo rolado e juros"));
  expect(screen.getByText("Saldo da fatura anterior")).toBeVisible();
  expect(screen.getByText("130")).toBeVisible();
  expect(screen.getByText("170")).toBeVisible();
  fireEvent.click(screen.getByLabelText("fev"));
  expect(screen.getByText("Sem compromissos identificados")).toBeVisible();
  expect(screen.queryByText(/Juros fora/)).toBeNull();
  rerender(<BillForecast {...card} bills={[]} />);
  expect(screen.getByText(/Sem ciclo/)).toBeVisible();
});

it("só inclui o ano na virada e sinaliza a ausência de corte", () => {
  const bills = forecastBills({
    ...card,
    cycles: ["2026-12-22", "2027-01-22", "2027-02-22"].map((due) => ({
      due,
      start: null,
      closing: null,
      entries: [],
    })),
  });
  render(<BillForecast {...card} bills={bills} />);
  expect(screen.getByLabelText("dez")).toBeChecked();
  expect(screen.getByText("jan 2027")).toBeVisible();
  expect(screen.getByText("fev")).toBeVisible();
  expect(screen.getByText(/sem fechamento confirmado/)).toBeVisible();
});

it("separa os adicionais da aberta e inicia o controle no vencimento seguinte", () => {
  const openDue = "2026-12-22";
  const bills = forecastBills({
    ...card,
    historyCents: [20000, 20000, 20000],
    cycles: [
      {
        due: openDue,
        start: null,
        closing: null,
        recordedCents: 58320,
        entries: [
          { description: "Livro", cents: 3000, newPurchase: true },
          { description: "Academia", cents: 4000, scheduled: true },
        ],
        carry: { cents: 10000 },
      },
      { due: "2027-01-22", start: null, closing: null, entries: [] },
      { due: "2027-02-22", start: null, closing: null, entries: [] },
    ],
  });
  render(<BillForecast {...card} bills={bills} openDue={openDue} />);
  expect(screen.queryByLabelText("dez")).toBeNull();
  expect(screen.getByLabelText("jan 2027")).toBeChecked();
  expect(screen.queryByText(/Total da fatura aberta|583|723/)).toBeNull();
  const summary = screen.getByText(/Nesta fatura/);
  expect(summary).toHaveTextContent(/140,00 em compromissos.*170,00 em compras novas/);
  expect(screen.getByText("Academia")).not.toBeVisible();
  fireEvent.click(summary);
  expect(screen.getByText("Academia")).toBeVisible();
  expect(screen.getByText("Saldo da fatura anterior")).toBeVisible();
  expect(screen.getByText(/Juros fora/)).toBeVisible();
  fireEvent.click(screen.getByLabelText("fev"));
  expect(screen.getByText("Vencimento previsto em 22 de fevereiro")).toBeVisible();
  expect(screen.getByText("Academia")).toBeVisible();
});

it("resume a aberta sem adicionais mesmo quando não há outra fatura", () => {
  const openDue = "2027-01-22";
  const bills = forecastBills({
    ...card,
    cycles: [{ due: openDue, start: null, closing: null, recordedCents: 5000, entries: [] }],
  });
  render(<BillForecast {...card} bills={bills} openDue={openDue} />);
  expect(screen.queryByText(/Sem ciclo|Já comprometido|50/)).toBeNull();
  fireEvent.click(screen.getByText(/Nada previsto além do registrado/));
  expect(screen.getByText(/3 ciclos completos/)).toBeVisible();
});

it("mostra só a estimativa restante se não há outros compromissos", () => {
  const openDue = "2027-01-22";
  const bills = forecastBills({
    ...card,
    historyCents: [10000, 10000, 10000],
    cycles: [
      {
        due: openDue,
        start: null,
        closing: null,
        recordedCents: 5000,
        entries: [{ description: "Livro", cents: 2500, newPurchase: true }],
      },
    ],
  });
  render(<BillForecast {...card} bills={bills} openDue={openDue} />);
  const summary = screen.getByText(/Nesta fatura/);
  expect(summary).toHaveTextContent(/75,00 em compras novas \(estimativa\)/);
  expect(summary).not.toHaveTextContent(/compromissos/);
});
