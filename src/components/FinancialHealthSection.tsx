"use client";

import { ComparisonList, EmptyState } from "@/components/common";
import { Section, SectionHeader, SectionTitle } from "@/components/ui/section";

interface IncomeSplitProps {
  income: number;
  expense: number;
  fixedExpensesTotal: number;
  installmentsTotal: number;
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

/** Quanto da renda foi para cada parte do gasto, e o que sobrou. */
export function IncomeSplit({
  income,
  expense,
  fixedExpensesTotal,
  installmentsTotal,
}: IncomeSplitProps) {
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
