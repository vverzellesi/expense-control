import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MetricCard } from "./metric-card";

describe("MetricCard", () => {
  it("mostra título e valor na cor normal do texto por padrão", () => {
    render(<MetricCard label="Total Gasto" value="R$ 100,00" />);
    expect(screen.getByText("Total Gasto")).toBeInTheDocument();
    expect(screen.getByText("R$ 100,00")).toHaveClass("text-foreground");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("usa vermelho apenas quando o tom indica problema", () => {
    render(<MetricCard label="Sobra" value="-R$ 10,00" tone="destructive" />);
    expect(screen.getByText("-R$ 10,00")).toHaveClass("text-destructive");
  });

  it("responde a clique, Enter e espaço quando é navegável", () => {
    const onClick = vi.fn();
    render(<MetricCard label="Renda" value="R$ 1,00" onClick={onClick} />);
    const card = screen.getByRole("button");
    fireEvent.click(card);
    fireEvent.keyDown(card, { key: "Enter" });
    fireEvent.keyDown(card, { key: " " });
    fireEvent.keyDown(card, { key: "a" });
    expect(onClick).toHaveBeenCalledTimes(3);
  });
});
