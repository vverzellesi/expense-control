import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { StatementView } from "./StatementView";
import type { CardStatementsResponse } from "@/lib/card-statements/types";

it("mostra o encaixe do PDF, a divergência de corte e o pagamento excluído da estimativa", () => {
  const data: CardStatementsResponse = { origin: "Lua", cards: ["Lua"], reason: "missing", statement: null, shared: false };
  const props = { period: { month: 1, year: 2027 }, pdfSlot: <div>Consultar PDF</div> };
  const { rerender } = render(<StatementView data={data} {...props} />);
  expect(screen.getByText("Consultar PDF")).toBeVisible();
  rerender(<StatementView {...props} data={{ ...data, reason: null, statement: {
    source: "estimate", status: "open", startDate: "2026-12-05", closingDate: "2027-01-04", dueDate: "2027-01-10",
    paidCents: null, balanceCents: null, paidDate: null, differenceCents: null, totalCents: 123, updatedAt: "2026-12-23",
    items: [{ kind: "purchase", id: "1", description: "Papelaria", date: "2026-12-02", cents: 123, outsideCycle: true, pending: true }],
    excluded: [{ kind: "payment", id: null, description: "Pagamento recebido", date: "2026-12-10", cents: -200 }],
  } }} />);
  expect(screen.getByText("Consultar PDF")).toBeVisible();
  expect(screen.getByText("Fechamento a confirmar")).toBeVisible();
  expect(screen.queryByText("Pendente")).toBeNull();

  expect(screen.getByText("Fora da estimativa (1)")).toBeVisible();
  expect(screen.queryByText("A pagar")).toBeNull();
  fireEvent.click(screen.getByText("Papelaria"));
  expect(screen.getByText(/Antes do início previsto/)).toBeVisible();
  expect(screen.getByText("Pendente")).toBeVisible();
});
