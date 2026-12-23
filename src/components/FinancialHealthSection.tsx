"use client";

import { ComparisonList, EmptyState, Money } from "@/components/common";
import { Section, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Stat, StatGroup } from "@/components/ui/stat";

interface FinancialHealthSectionProps {
  income: number;
  expense: number;
  fixedExpensesTotal: number;
  installmentsTotal: number;
  onNavigate?: (path: string) => void;
}

export function getCommitmentLevel(percentage: number): "green" | "yellow" | "red" {
  if (percentage < 70) return "green";
  if (percentage <= 90) return "yellow";
  return "red";
}

export function calculateFinancialHealth(
  income: number,
  expense: number,
  fixedExpensesTotal: number,
  installmentsTotal: number,
) {
  const variableTotal = Math.max(0, expense - fixedExpensesTotal - installmentsTotal);
  const available = income - expense;
  const commitmentPercentage = income > 0 ? (expense / income) * 100 : 0;
  const level = getCommitmentLevel(commitmentPercentage);

  return {
    fixedTotal: fixedExpensesTotal,
    installmentsTotal,
    variableTotal,
    available,
    commitmentPercentage,
    level,
  };
}

export function FinancialHealthSection({
  income,
  expense,
  onNavigate,
}: Pick<FinancialHealthSectionProps, "income" | "expense" | "onNavigate">) {
  const { available, commitmentPercentage } = calculateFinancialHealth(income, expense, 0, 0);

  return (
    <StatGroup>
      <Stat label="Renda do mês" onClick={onNavigate && (() => onNavigate("type=INCOME"))}>
        <Money value={income} />
      </Stat>
      <Stat label="Total gasto" onClick={onNavigate && (() => onNavigate("type=EXPENSE"))}>
        <Money value={expense} />
      </Stat>
      <Stat label="Comprometimento">
        {income > 0 ? `${commitmentPercentage.toFixed(0)}%` : "—"}
      </Stat>
      <Stat label="Sobra disponível">
        <Money value={available} />
      </Stat>
    </StatGroup>
  );
}

/** Quanto da renda foi para cada parte do gasto, e o que sobrou. */
export function IncomeSplit({
  income,
  expense,
  fixedExpensesTotal,
  installmentsTotal,
}: Omit<FinancialHealthSectionProps, "onNavigate">) {
  const health = calculateFinancialHealth(income, expense, fixedExpensesTotal, installmentsTotal);
  const parts = [
    { id: "fixed", name: "Fixas", value: health.fixedTotal },
    { id: "installments", name: "Parcelas", value: health.installmentsTotal },
    { id: "variable", name: "Variável", value: health.variableTotal },
    { id: "available", name: "Sobra", value: Math.max(0, health.available) },
  ].filter((part) => part.value > 0);

  return (
    <Section>
      <SectionHeader>
        <SectionTitle>Divisão da renda</SectionTitle>
      </SectionHeader>
      {income > 0 ? (
        <ComparisonList items={parts} nameLabel="Parte" total={income} />
      ) : (
        <EmptyState title="Adicione suas receitas para ver o comprometimento da renda" />
      )}
    </Section>
  );
}
