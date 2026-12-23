"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Stat, StatGroup } from "@/components/ui/stat";
import { FixedVariableChart } from "@/components/Charts/FixedVariableChart";
import { formatCurrency, formatDate, parseDateLocal } from "@/lib/utils";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

interface FlexibilityBreakdown {
  essential: number;
  negotiable: number;
  variable: number;
  unclassified: number;
}

interface FlexibilityMonthlyEntry {
  monthLabel: string;
  essential: number;
  negotiable: number;
  variable: number;
  unclassified: number;
}

interface FixedVariableData {
  currentMonth: {
    fixed: number;
    variable: number;
    total: number;
    fixedPercentage: number;
  };
  monthlyBreakdown: {
    monthLabel: string;
    fixed: number;
    variable: number;
  }[];
  fixedExpenses: {
    description: string;
    amount: number;
    categoryName: string;
  }[];
  topVariableExpenses: {
    description: string;
    amount: number;
    categoryName: string;
    date: string;
  }[];
  flexibilityBreakdown: FlexibilityBreakdown | null;
  flexibilityMonthly: FlexibilityMonthlyEntry[] | null;
}

interface Props {
  filterMonth: string;
  filterYear: string;
}

export function FixedVariableTab({ filterMonth, filterYear }: Props) {
  const [data, setData] = useState<FixedVariableData | null>(null);
  const [loading, setLoading] = useState(true);
  const [reductionPercent, setReductionPercent] = useState(20);

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(
          `/api/reports/fixed-variable?month=${filterMonth}&year=${filterYear}`
        );
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        console.error("Error fetching fixed/variable data:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [filterMonth, filterYear]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        Sem dados para exibir
      </div>
    );
  }

  const hasFlexibility = data.flexibilityBreakdown !== null;

  return (
    <div className="space-y-6">
      {hasFlexibility && data.flexibilityBreakdown ? (
        <FlexibilityView
          data={data}
          flexBreakdown={data.flexibilityBreakdown}
          flexMonthly={data.flexibilityMonthly!}
          reductionPercent={reductionPercent}
          setReductionPercent={setReductionPercent}
        />
      ) : (
        <BinaryView data={data} />
      )}
    </div>
  );
}

/** 3-way FlexibilityType view */
function FlexibilityView({
  data,
  flexBreakdown,
  flexMonthly,
  reductionPercent,
  setReductionPercent,
}: {
  data: FixedVariableData;
  flexBreakdown: FlexibilityBreakdown;
  flexMonthly: FlexibilityMonthlyEntry[];
  reductionPercent: number;
  setReductionPercent: (v: number) => void;
}) {
  const total = flexBreakdown.essential + flexBreakdown.negotiable + flexBreakdown.variable + flexBreakdown.unclassified;
  const savings = (flexBreakdown.variable * reductionPercent) / 100;

  return (
    <>
      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Essenciais" hint={<>{total > 0 && (
              <>
                {((flexBreakdown.essential / total) * 100).toFixed(1)}% do total
              </>
            )}</>}>
          {formatCurrency(flexBreakdown.essential)}
        </Stat>

        <Stat label="Negociáveis" hint={<>{total > 0 && (
              <>
                {((flexBreakdown.negotiable / total) * 100).toFixed(1)}% do total
              </>
            )}</>}>
          {formatCurrency(flexBreakdown.negotiable)}
        </Stat>

        <Stat label="Variáveis" hint={<>{total > 0 && (
              <>
                {((flexBreakdown.variable / total) * 100).toFixed(1)}% do total
              </>
            )}</>}>
          {formatCurrency(flexBreakdown.variable)}
        </Stat>

        {flexBreakdown.unclassified > 0 && (
          <Stat label="Sem classificação" hint={<>{total > 0 && (
                <>
                  {((flexBreakdown.unclassified / total) * 100).toFixed(1)}% do total
                </>
              )}</>}>
            {formatCurrency(flexBreakdown.unclassified)}
          </Stat>
        )}
      </StatGroup>

      {/* Simulator */}
      <Section>
        <SectionHeader>
          <SectionTitle>Simulador de economia</SectionTitle>
        </SectionHeader>
        <SectionContent className="space-y-4">
          <div className="flex items-center gap-4">
            <label htmlFor="reduction-slider" className="text-sm font-medium text-foreground whitespace-nowrap">
              Redução em variáveis:
            </label>
            <input
              id="reduction-slider"
              type="range"
              min={0}
              max={50}
              step={5}
              value={reductionPercent}
              onChange={(e) => setReductionPercent(Number(e.target.value))}
              className="flex-1 h-2 bg-muted rounded-lg appearance-none cursor-pointer accent-primary"
            />
            <span className="text-sm font-semibold min-w-[3rem] text-right">
              {reductionPercent}%
            </span>
          </div>
          <div className="rounded-md bg-muted p-4">
            <p className="text-sm">
              Se reduzir variáveis em <strong>{reductionPercent}%</strong>, economiza{" "}
              <strong>{formatCurrency(savings)}/mês</strong>
              {" "}({formatCurrency(savings * 12)}/ano)
            </p>
          </div>
        </SectionContent>
      </Section>

      {/* Chart */}
      <Section>
        <SectionHeader>
          <SectionTitle>Evolução por flexibilidade (12 meses)</SectionTitle>
        </SectionHeader>
        <SectionContent>
          {flexMonthly.length > 0 ? (
            <FixedVariableChart data={data.monthlyBreakdown} flexibilityData={flexMonthly} />
          ) : (
            <div className="flex h-64 items-center justify-center text-muted-foreground">
              Sem dados para exibir
            </div>
          )}
        </SectionContent>
      </Section>

      {/* Expense Lists (binary view still useful) */}
      <div className="grid gap-6 md:grid-cols-2">
        <Section>
          <SectionHeader>
            <SectionTitle>Despesas fixas do mês</SectionTitle>
          </SectionHeader>
          <SectionContent>
            {data.fixedExpenses.length > 0 ? (
              <div className="space-y-3">
                {data.fixedExpenses.map((expense, idx) => (
                  <div key={idx} className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-sm">{expense.description}</div>
                      <div className="text-xs text-muted-foreground">{expense.categoryName}</div>
                    </div>
                    <span className="font-semibold text-sm">
                      {formatCurrency(expense.amount)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-32 items-center justify-center text-muted-foreground text-sm">
                Nenhuma despesa fixa neste mês
              </div>
            )}
          </SectionContent>
        </Section>

        <Section>
          <SectionHeader>
            <SectionTitle>Top 10 despesas variáveis</SectionTitle>
          </SectionHeader>
          <SectionContent>
            {data.topVariableExpenses.length > 0 ? (
              <div className="space-y-3">
                {data.topVariableExpenses.map((expense, idx) => (
                  <div key={idx} className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-sm">{expense.description}</div>
                      <div className="text-xs text-muted-foreground">
                        {expense.categoryName} - {formatDate(parseDateLocal(expense.date))}
                      </div>
                    </div>
                    <span className="font-semibold text-sm">
                      {formatCurrency(expense.amount)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-32 items-center justify-center text-muted-foreground text-sm">
                Nenhuma despesa variável neste mês
              </div>
            )}
          </SectionContent>
        </Section>
      </div>
    </>
  );
}

/** Binary (fixed/variable) fallback view */
function BinaryView({ data }: { data: FixedVariableData }) {
  return (
    <>
      {/* CTA to classify categories */}
      <Section>
        <SectionContent>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">
                Classifique suas categorias para ver análise detalhada
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Com a classificação de flexibilidade, você verá 3 camadas (essencial, negociável, variável) e um simulador de economia.
              </p>
            </div>
            <Link
              href="/categories"
              className="inline-flex items-center shrink-0 gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground"
            >
              Categorias
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </SectionContent>
      </Section>

      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Despesas fixas">
          {formatCurrency(data.currentMonth.fixed)}
        </Stat>

        <Stat label="Despesas variáveis">
          {formatCurrency(data.currentMonth.variable)}
        </Stat>

        <Stat label="% Fixas">
          {data.currentMonth.fixedPercentage.toFixed(1)}%
        </Stat>

        <Stat label="Total">
          {formatCurrency(data.currentMonth.total)}
        </Stat>
      </StatGroup>

      {/* Chart */}
      <Section>
        <SectionHeader>
          <SectionTitle>Evolução fixas vs variáveis (12 meses)</SectionTitle>
        </SectionHeader>
        <SectionContent>
          {data.monthlyBreakdown.length > 0 ? (
            <FixedVariableChart data={data.monthlyBreakdown} />
          ) : (
            <div className="flex h-64 items-center justify-center text-muted-foreground">
              Sem dados para exibir
            </div>
          )}
        </SectionContent>
      </Section>

      {/* Expense Lists */}
      <div className="grid gap-6 md:grid-cols-2">
        <Section>
          <SectionHeader>
            <SectionTitle>Despesas fixas do mês</SectionTitle>
          </SectionHeader>
          <SectionContent>
            {data.fixedExpenses.length > 0 ? (
              <div className="space-y-3">
                {data.fixedExpenses.map((expense, idx) => (
                  <div key={idx} className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-sm">{expense.description}</div>
                      <div className="text-xs text-muted-foreground">{expense.categoryName}</div>
                    </div>
                    <span className="font-semibold text-sm">
                      {formatCurrency(expense.amount)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-32 items-center justify-center text-muted-foreground text-sm">
                Nenhuma despesa fixa neste mês
              </div>
            )}
          </SectionContent>
        </Section>

        <Section>
          <SectionHeader>
            <SectionTitle>Top 10 despesas variáveis</SectionTitle>
          </SectionHeader>
          <SectionContent>
            {data.topVariableExpenses.length > 0 ? (
              <div className="space-y-3">
                {data.topVariableExpenses.map((expense, idx) => (
                  <div key={idx} className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-sm">{expense.description}</div>
                      <div className="text-xs text-muted-foreground">
                        {expense.categoryName} - {formatDate(parseDateLocal(expense.date))}
                      </div>
                    </div>
                    <span className="font-semibold text-sm">
                      {formatCurrency(expense.amount)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-32 items-center justify-center text-muted-foreground text-sm">
                Nenhuma despesa variável neste mês
              </div>
            )}
          </SectionContent>
        </Section>
      </div>
    </>
  );
}
