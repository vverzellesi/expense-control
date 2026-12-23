import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StatementDocumentSummary } from "./StatementDocumentSummary";
import { readStatementDocument } from "@/lib/statement-document";

vi.mock("@/lib/statement-document", () => ({ readStatementDocument: vi.fn() }));

it("confere o mês do PDF, descarta leituras antigas e permite fechar o resumo", async () => {
  const summary = { dueDate: "2026-08-25", previous: 0, carried: 0, payments: 0, activity: 1234, total: 1234 };
  vi.mocked(readStatementDocument).mockResolvedValueOnce({ ...summary, dueDate: "2026-07-25" })
    .mockResolvedValueOnce(summary).mockResolvedValueOnce(null);
  render(<StatementDocumentSummary period={{ year: 2026, month: 8 }} />);
  const open = () => fireEvent.change(screen.getByLabelText(/Abrir PDF/), {
    target: { files: [{ arrayBuffer: async () => new ArrayBuffer(0) }] },
  });
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent("outro mês");
  open();
  expect(await screen.findByText(/25\/08\/2026/)).toBeInTheDocument();
  expect(screen.getByText("Total da fatura no PDF").parentElement).toHaveTextContent("12,34");
  fireEvent.click(screen.getByText("Fechar resumo"));
  expect(screen.queryByText(/25\/08\/2026/)).toBeNull();
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent("conferir os totais");
});
