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
  expect(screen.getByText(/Juros fora/)).toBeVisible();
  fireEvent.click(screen.getByText("Saldo rolado e juros"));
  expect(screen.getByText("Saldo da fatura anterior")).toBeVisible();
  expect(screen.getByText("130")).toBeVisible();
  expect(screen.getByText("170")).toBeVisible();
  fireEvent.click(screen.getByLabelText("22/02/2027"));
  expect(screen.getByText("Sem compromissos identificados")).toBeVisible();
  expect(screen.queryByText(/Juros fora/)).toBeNull();
  rerender(<BillForecast {...card} bills={[]} />);
  expect(screen.getByText(/Sem ciclo/)).toBeVisible();
});
