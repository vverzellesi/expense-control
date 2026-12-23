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
import type { CalendarOverview } from "@/lib/spending-views/month";
import type { FinancialScoreResult } from "@/lib/financial-score";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { cn, formatCurrency } from "@/lib/utils";
import { LoadError, RowsSkeleton } from "./parts";
import { monthQuery, spendingHref } from "./view";

type ExtrasProps = { overview: CalendarOverview; cache: ApiCache };

interface InstallmentChanges {
  ending: Array<{ description: string; currentInstallment: number; totalInstallments: number; monthlyAmount: number }>;
  starting: Array<{ description: string; monthlyAmount: number; endDate: string }>;
}

/**
 * Bloco discreto no fim da página, com o que não responde "quanto gastei e para onde foi".
 * Começa fechado e só busca quando é aberto.
 */
export function MonthExtras({ overview, cache }: ExtrasProps) {
  const [open, setOpen] = useState(false);
  const { canViewBudgets, canViewIncomes, canViewInvestments } = useSpacePermissions();
  const contents = [
    canViewBudgets && "orçamentos",
    canViewIncomes && "divisão da renda",
    canViewIncomes && overview.scope === "personal" && "meta de economia e saúde financeira",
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
        {open && <ExtrasContent overview={overview} cache={cache} />}
      </div>
    </section>
  );
}

function ExtrasContent({ overview, cache }: ExtrasProps) {
  const { canViewBudgets, canViewIncomes, canViewInvestments } = useSpacePermissions();
  const { period, extras, totals } = overview;
  const query = monthQuery(period);
  const personalIncome = canViewIncomes && overview.scope === "personal";
  const score = useApi<FinancialScoreResult>(personalIncome ? `/api/insights/financial-score?${query}` : null, cache);
  const installments = useApi<InstallmentChanges>(`/api/insights/installment-alerts?${query}`, cache);

  return (
    <div className="grid gap-x-14 gap-y-8 pb-4 pt-3 lg:grid-cols-2">
      {canViewBudgets && <Budgets budgets={extras.budgets} period={period} />}
      {canViewIncomes && totals.income !== null && totals.balance !== null && (
        <div className="min-w-0 space-y-8">
          {personalIncome && <SavingsGoal goal={extras.savingsGoal} current={totals.balance} />}
          <IncomeSplit
            income={totals.income}
            expense={totals.expense}
            fixedExpensesTotal={extras.fixedExpensesTotal}
            installmentsTotal={extras.installmentsTotal}
          />
        </div>
      )}

      {personalIncome &&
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

function Budgets({ budgets, period }: { budgets: CalendarOverview["extras"]["budgets"]; period: MonthValue }) {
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
                budget.spent > budget.budgetAmount ? (
                  <span className="text-warning">
                    Passou {formatCurrency(budget.spent - budget.budgetAmount)} do limite
                  </span>
                ) : (
                  `${(budget.budgetAmount > 0 ? 100 * budget.spent / budget.budgetAmount : 0).toFixed(0)}% do limite`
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

function SavingsGoal({ goal, current }: { goal: number | null; current: number }) {
  const percentage = goal ? (current / goal) * 100 : 0;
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
            <Money value={current} className="text-xl font-semibold" />
            <span className="text-[13px] text-muted-foreground">de {formatCurrency(goal)}</span>
          </div>
          <ComparisonBar value={percentage} max={100} />
          <p className="text-xs text-muted-foreground">
            {current >= goal ? "Meta atingida" : `${Math.max(0, percentage).toFixed(0)}% da meta`}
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
