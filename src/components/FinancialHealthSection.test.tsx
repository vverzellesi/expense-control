import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  FinancialHealthSection,
  IncomeSplit,
  calculateFinancialHealth,
  getCommitmentLevel,
} from "./FinancialHealthSection";

describe("getCommitmentLevel", () => {
  it("returns green when below 70%", () => {
    expect(getCommitmentLevel(0)).toBe("green");
    expect(getCommitmentLevel(50)).toBe("green");
    expect(getCommitmentLevel(69.9)).toBe("green");
  });

  it("returns yellow when between 70% and 90%", () => {
    expect(getCommitmentLevel(70)).toBe("yellow");
    expect(getCommitmentLevel(80)).toBe("yellow");
    expect(getCommitmentLevel(90)).toBe("yellow");
  });

  it("returns red when above 90%", () => {
    expect(getCommitmentLevel(91)).toBe("red");
    expect(getCommitmentLevel(100)).toBe("red");
    expect(getCommitmentLevel(150)).toBe("red");
  });
});

describe("calculateFinancialHealth", () => {
  it("calculates totals correctly", () => {
    const result = calculateFinancialHealth(5000, 3000, 1500, 300);
    expect(result.fixedTotal).toBe(1500);
    expect(result.installmentsTotal).toBe(300);
    expect(result.variableTotal).toBe(1200);
    expect(result.available).toBe(2000);
    expect(result.commitmentPercentage).toBe(60);
    expect(result.level).toBe("green");
  });

  it("handles zero income", () => {
    const result = calculateFinancialHealth(0, 500, 500, 0);
    expect(result.commitmentPercentage).toBe(0);
    expect(result.available).toBe(-500);
    expect(result.level).toBe("green");
  });

  it("clamps variable to zero when fixed + installments exceed expense", () => {
    const result = calculateFinancialHealth(5000, 1000, 800, 500);
    expect(result.variableTotal).toBe(0);
  });

  it("returns red level for high commitment", () => {
    const result = calculateFinancialHealth(5000, 4800, 2000, 0);
    expect(result.commitmentPercentage).toBe(96);
    expect(result.level).toBe("red");
  });

  it("returns yellow level for moderate commitment", () => {
    const result = calculateFinancialHealth(5000, 4000, 2000, 0);
    expect(result.commitmentPercentage).toBe(80);
    expect(result.level).toBe("yellow");
  });
});

const defaultProps = {
  income: 5000,
  expense: 3000,
  fixedExpensesTotal: 1500,
  installmentsTotal: 300,
};

describe("FinancialHealthSection", () => {
  it("mostra os quatro números, sem vermelho nem verde", () => {
    const { container } = render(<FinancialHealthSection income={3000} expense={4000} />);
    expect(screen.getByText("Renda do mês")).toBeInTheDocument();
    expect(screen.getByText("Total gasto")).toBeInTheDocument();
    expect(screen.getByText("Sobra disponível")).toBeInTheDocument();
    expect(screen.getByText("133%")).toBeInTheDocument();
    expect(container.querySelector(".text-destructive, .text-positive")).toBeNull();
  });

  it("não calcula comprometimento sem renda", () => {
    render(<FinancialHealthSection income={0} expense={100} />);
    expect(screen.getByText("\u2014")).toBeInTheDocument();
  });

  it("abre as transações de renda e de gasto", () => {
    const onNavigate = vi.fn();
    render(<FinancialHealthSection income={3000} expense={1000} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole("button", { name: "Renda do mês" }));
    fireEvent.click(screen.getByRole("button", { name: "Total gasto" }));
    expect(onNavigate.mock.calls).toEqual([["type=INCOME"], ["type=EXPENSE"]]);
  });
});

describe("IncomeSplit", () => {
  const names = () => screen.getAllByRole("listitem").map((item) => item.textContent?.match(/^[^0-9]+/)?.[0]);

  it("divide a renda em partes, com percentual sobre a renda", () => {
    render(<IncomeSplit {...defaultProps} />);
    expect(names()).toEqual(["Fixas", "Parcelas", "Variável", "Sobra"]);
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("30%");
  });

  it("esconde partes zeradas e a sobra negativa", () => {
    render(<IncomeSplit {...defaultProps} income={3000} expense={5000} installmentsTotal={0} />);
    expect(names()).toEqual(["Fixas", "Variável"]);
  });

  it("pede as receitas quando não há renda", () => {
    render(<IncomeSplit income={0} expense={0} fixedExpensesTotal={0} installmentsTotal={0} />);
    expect(screen.getByText("Adicione suas receitas para ver o comprometimento da renda")).toBeInTheDocument();
  });
});
