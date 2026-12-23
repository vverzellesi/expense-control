"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import {
  CategoryIcon,
  ComparisonBar,
  EmptyState,
  List,
  ListRow,
  Money,
  type MonthValue,
} from "@/components/common";
import { IncomeSplit } from "@/components/FinancialHealthSection";
import { InvestmentDashboardCard } from "@/components/InvestmentDashboardCard";
import { Section, SectionHeader, SectionTitle } from "@/components/ui/section";
import { useApi, type ApiCache } from "@/hooks/useApi";
import type { FinancialScoreResult } from "@/lib/financial-score";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { cn, formatCurrency } from "@/lib/utils";
import { LoadError, RowsSkeleton } from "./parts";
import { monthQuery, spendingHref } from "./view";

/** Parte de /api/summary usada aqui. */
interface SummaryResponse {
  summary: { income: number; expense: number };
  savingsGoal: { goal: number; current: number; percentage: number | null; isAchieved: boolean } | null;
  allBudgets: Array<{
    categoryId: string;
    categoryName: string;
    budgetAmount: number;
    spent: number;
    percentage: number;
    isOver: boolean;
  }>;
  fixedExpensesTotal: number;
  installmentsTotal: number;
}

interface InstallmentChanges {
  ending: Array<{ description: string; currentInstallment: number; totalInstallments: number; monthlyAmount: number }>;
  starting: Array<{ description: string; monthlyAmount: number; endDate: string }>;
}

/**
 * Bloco discreto no fim da página, com o que não responde "quanto gastei e para onde foi".
 * Começa fechado e só busca quando é aberto.
 */
export function MonthExtras({ period, cache }: { period: MonthValue; cache: ApiCache }) {
  const [open, setOpen] = useState(false);
  const { canViewBudgets, canViewIncomes, canViewInvestments } = useSpacePermissions();
  const contents = [
    canViewBudgets && "orçamentos",
    canViewIncomes && "meta de economia",
    canViewIncomes && "saúde financeira",
    "parcelas que mudam",
    canViewInvestments && "investimentos",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <section className="border-t">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="mais-sobre-o-mes"
          onClick={() => setOpen(!open)}
          className="flex min-h-14 w-full items-center gap-4 rounded-sm py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="min-w-0 flex-1">
            <span className="section-title block">Mais sobre o mês</span>
            <span className="block text-[13px] font-normal leading-[18px] text-muted-foreground first-letter:uppercase">
              {contents}
            </span>
          </span>
          <ChevronDown
            className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </h2>
      <div id="mais-sobre-o-mes" hidden={!open}>
        {open && <ExtrasContent period={period} cache={cache} />}
      </div>
    </section>
  );
}

function ExtrasContent({ period, cache }: { period: MonthValue; cache: ApiCache }) {
  const { canViewBudgets, canViewIncomes, canViewInvestments } = useSpacePermissions();
  const query = monthQuery(period);
  const summary = useApi<SummaryResponse>(`/api/summary?${query}`, cache);
  const score = useApi<FinancialScoreResult>(canViewIncomes ? `/api/insights/financial-score?${query}` : null, cache);
  const installments = useApi<InstallmentChanges>(`/api/insights/installment-alerts?${query}`, cache);

  return (
    <div className="grid gap-x-14 gap-y-8 pb-4 pt-3 lg:grid-cols-2">
      {summary.failed ? (
        <LoadError title="Não foi possível carregar os números do mês" onRetry={summary.retry} />
      ) : !summary.data ? (
        <RowsSkeleton rows={4} label="Carregando os números do mês" />
      ) : (
        <>
          {canViewBudgets && <Budgets budgets={summary.data.allBudgets} period={period} />}
          {canViewIncomes && (
            <div className="min-w-0 space-y-8">
              <SavingsGoal goal={summary.data.savingsGoal} />
              <IncomeSplit
                income={summary.data.summary.income}
                expense={summary.data.summary.expense}
                fixedExpensesTotal={summary.data.fixedExpensesTotal}
                installmentsTotal={summary.data.installmentsTotal}
              />
            </div>
          )}
        </>
      )}

      {canViewIncomes &&
        (score.failed ? (
          <LoadError title="Não foi possível carregar a saúde financeira" onRetry={score.retry} />
        ) : !score.data ? (
          <RowsSkeleton rows={4} label="Carregando a saúde financeira" />
        ) : (
          <FinancialScore score={score.data} />
        ))}

      {installments.failed ? (
        <LoadError title="Não foi possível carregar as parcelas" onRetry={installments.retry} />
      ) : !installments.data ? (
        <RowsSkeleton rows={2} label="Carregando as parcelas" />
      ) : (
        <InstallmentsThatChange changes={installments.data} />
      )}

      {canViewInvestments && <InvestmentDashboardCard />}
    </div>
  );
}

const settingsLink =
  "rounded-sm text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Budgets({ budgets, period }: { budgets: SummaryResponse["allBudgets"]; period: MonthValue }) {
  return (
    <Section>
      <SectionHeader className="flex-row items-center justify-between">
        <SectionTitle>Orçamentos</SectionTitle>
        <Link href="/settings" className={settingsLink}>
          Editar orçamentos
        </Link>
      </SectionHeader>
      {budgets.length === 0 ? (
        <EmptyState title="Nenhum orçamento definido" />
      ) : (
        <List>
          {budgets.map((budget) => (
            <ListRow
              key={budget.categoryId}
              href={spendingHref(period, { categoryId: budget.categoryId })}
              leading={<CategoryIcon name={budget.categoryName} />}
              title={<span title={budget.categoryName}>{budget.categoryName}</span>}
              description={
                budget.isOver ? (
                  <span className="text-warning">
                    Passou {formatCurrency(budget.spent - budget.budgetAmount)} do limite
                  </span>
                ) : (
                  `${budget.percentage.toFixed(0)}% do limite`
                )
              }
              value={<Money value={budget.spent} currency={false} />}
              valueDescription={`de ${formatCurrency(budget.budgetAmount)}`}
            />
          ))}
        </List>
      )}
    </Section>
  );
}

function SavingsGoal({ goal }: { goal: SummaryResponse["savingsGoal"] }) {
  return (
    <Section>
      <SectionHeader className="flex-row items-center justify-between">
        <SectionTitle>Meta de economia</SectionTitle>
        <Link href="/settings" className={settingsLink}>
          {goal ? "Editar meta" : "Definir meta"}
        </Link>
      </SectionHeader>
      {goal ? (
        <div className="space-y-2 border-t py-3">
          <div className="flex items-baseline justify-between gap-4">
            <Money value={goal.current} className="text-xl font-semibold" />
            <span className="text-[13px] text-muted-foreground">de {formatCurrency(goal.goal)}</span>
          </div>
          <ComparisonBar value={goal.percentage ?? 0} max={100} />
          <p className="text-xs text-muted-foreground">
            {goal.isAchieved ? "Meta atingida" : `${Math.max(0, goal.percentage ?? 0).toFixed(0)}% da meta`}
          </p>
        </div>
      ) : (
        <EmptyState title="Nenhuma meta definida" />
      )}
    </Section>
  );
}

function FinancialScore({ score }: { score: FinancialScoreResult }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>Saúde financeira: {score.score} de 100</SectionTitle>
      </SectionHeader>
      <ul>
        {Object.entries(score.factors).map(([key, factor]) => (
          <li key={key} className="space-y-2 border-t py-3">
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">{factor.description}</span>
              <span className="font-medium">{factor.score}</span>
            </div>
            <ComparisonBar value={factor.score} max={100} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function InstallmentsThatChange({ changes: { ending, starting } }: { changes: InstallmentChanges }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>Parcelas que mudam</SectionTitle>
      </SectionHeader>
      {ending.length + starting.length === 0 ? (
        <EmptyState title="Nenhuma parcela começa ou termina neste mês" />
      ) : (
        <List>
          {ending.map((item, index) => (
            <ListRow
              key={`ending-${index}`}
              title={item.description}
              description={`Termina, ${item.currentInstallment} de ${item.totalInstallments}`}
              value={<Money value={item.monthlyAmount} currency={false} />}
              valueDescription="por mês"
            />
          ))}
          {starting.map((item, index) => (
            <ListRow
              key={`starting-${index}`}
              title={item.description}
              description={`Nova, até ${new Date(item.endDate).toLocaleDateString("pt-BR", { month: "short", year: "numeric" })}`}
              value={<Money value={item.monthlyAmount} currency={false} />}
              valueDescription="por mês"
            />
          ))}
        </List>
      )}
    </Section>
  );
}
