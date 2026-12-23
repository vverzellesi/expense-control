"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import {
  CategoryIcon,
  ComparisonBar,
  ComparisonList,
  EmptyState,
  List,
  ListRow,
  Money,
  MonthlyBars,
  monthName as nameOfMonth,
  shiftMonth,
} from "@/components/common";
import { FinancialHealthSection, IncomeSplit } from "@/components/FinancialHealthSection";
import { InvestmentDashboardCard } from "@/components/InvestmentDashboardCard";
import { OnboardingModal } from "@/components/onboarding/OnboardingModal";
import { Button } from "@/components/ui/button";
import { Section, SectionDescription, SectionHeader, SectionTitle } from "@/components/ui/section";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { formatCurrency } from "@/lib/utils";
import type { Transaction, Category, UnusualTransaction, WeeklySummary, WeeklyBreakdown } from "@/types";
import type { ProjectionResult } from "@/lib/projection";
import type { DebtAlert } from "@/lib/debt-detector";
import type { CardScoreResult } from "@/lib/card-score";
import type { FinancialScoreResult } from "@/lib/financial-score";

interface BudgetAlert {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  budgetAmount: number;
  spent: number;
  percentage: number;
  isOver: boolean;
}

interface SavingsGoal {
  goal: number;
  current: number;
  percentage: number | null;
  isAchieved: boolean;
}

interface SummaryData {
  summary: {
    income: number;
    expense: number;
    balance: number;
  };
  comparison: {
    incomeChange: number;
    expenseChange: number;
    balanceChange: number;
    previousMonth: {
      income: number;
      expense: number;
      balance: number;
    };
  };
  savingsGoal: SavingsGoal | null;
  categoryBreakdown: {
    categoryId: string;
    categoryName: string;
    categoryColor: string;
    total: number;
    percentage: number;
    previousTotal: number | null;
    changePercentage: number | null;
  }[];
  monthlyData: {
    month: string;
    year: number;
    income: number;
    expense: number;
  }[];
  budgetAlerts: BudgetAlert[];
  allBudgets: BudgetAlert[];
  fixedExpenses: (Transaction & { category: Category | null })[];
  fixedExpensesTotal: number;
  installmentsTotal: number;
  upcomingInstallments: (Transaction & { category: Category | null })[];
  weeklySummary: WeeklySummary | null;
  weeklyBreakdown: WeeklyBreakdown | null;
}

interface InstallmentAlert {
  ending: Array<{
    description: string;
    currentInstallment: number;
    totalInstallments: number;
    monthlyAmount: number;
    categoryName: string | null;
  }>;
  starting: Array<{
    description: string;
    currentInstallment: number;
    totalInstallments: number;
    monthlyAmount: number;
    totalCommitment: number;
    endDate: string;
    categoryName: string | null;
  }>;
}

interface DuplicateGroup {
  merchant: string;
  amount: number;
  count: number;
  transactions: Array<{
    id: string;
    description: string;
    date: string;
    origin: string | null;
  }>;
}

function ProjectionSection({ projection }: { projection: ProjectionResult }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>Ainda previsto para o mês</SectionTitle>
        <SectionDescription>
          Com os itens abaixo, o gasto chega a {formatCurrency(projection.projectedTotal)}, ou{" "}
          {projection.projectedPercentage.toFixed(0)}% da renda.
        </SectionDescription>
      </SectionHeader>
      <List>
        {projection.pendingItems.map((item, index) => (
          <ListRow
            key={index}
            title={item.description}
            description={item.type === "recurring" ? "Fixa" : "Parcela"}
            value={<Money value={item.amount} currency={false} />}
          />
        ))}
      </List>
    </Section>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const permissions = useSpacePermissions();
  const [data, setData] = useState<SummaryData | null>(null);
  const [unusualTransactions, setUnusualTransactions] = useState<UnusualTransaction[]>([]);
  const [projection, setProjection] = useState<ProjectionResult | null>(null);
  const [installmentAlerts, setInstallmentAlerts] = useState<InstallmentAlert | null>(null);
  const [debtAlerts, setDebtAlerts] = useState<DebtAlert[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([]);
  const [cardScores, setCardScores] = useState<CardScoreResult[]>([]);
  const [financialScore, setFinancialScore] = useState<FinancialScoreResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const currentDate = new Date();
  const currentMonth = currentDate.getMonth() + 1;
  const currentYear = currentDate.getFullYear();

  useEffect(() => {
    async function fetchData() {
      try {
        const [summaryRes, unusualRes, projectionRes, installmentAlertsRes, debtAlertRes, duplicatesRes, cardScoreRes, financialScoreRes] = await Promise.all([
          fetch(`/api/summary?month=${currentMonth}&year=${currentYear}`),
          fetch(`/api/transactions/unusual?month=${currentMonth}&year=${currentYear}&threshold=2`),
          fetch(`/api/insights/projection?month=${currentMonth}&year=${currentYear}`),
          fetch(`/api/insights/installment-alerts?month=${currentMonth}&year=${currentYear}`),
          fetch(`/api/insights/debt-alert?month=${currentMonth}&year=${currentYear}`),
          fetch(`/api/insights/duplicates?month=${currentMonth}&year=${currentYear}`),
          fetch(`/api/insights/card-score?month=${currentMonth}&year=${currentYear}`),
          fetch(`/api/insights/financial-score?month=${currentMonth}&year=${currentYear}`),
        ]);
        const summaryJson = await summaryRes.json();
        const unusualJson = await unusualRes.json();
        const projectionJson = projectionRes.ok ? await projectionRes.json() : null;
        const installmentAlertsJson = installmentAlertsRes.ok ? await installmentAlertsRes.json() : null;
        const debtAlertJson = debtAlertRes.ok ? await debtAlertRes.json() : null;
        const duplicatesJson = duplicatesRes.ok ? await duplicatesRes.json() : null;
        const cardScoreJson = cardScoreRes.ok ? await cardScoreRes.json() : null;
        const financialScoreJson = financialScoreRes.ok ? await financialScoreRes.json() : null;
        setData(summaryJson);
        setUnusualTransactions(unusualJson.transactions || []);
        setProjection(projectionJson);
        setInstallmentAlerts(installmentAlertsJson?.ending ? installmentAlertsJson : null);
        setDebtAlerts(debtAlertJson?.alerts || []);
        setDuplicates(duplicatesJson?.duplicates || []);
        setCardScores(cardScoreJson?.scores || []);
        setFinancialScore(financialScoreJson?.score !== undefined ? financialScoreJson : null);
      } catch (error) {
        console.error("Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, [currentMonth, currentYear]);

  // Check if user has seen onboarding tutorial
  useEffect(() => {
    async function checkOnboarding() {
      try {
        const res = await fetch("/api/settings?key=hasSeenOnboarding");
        if (!res.ok) {
          return;
        }
        const data = await res.json();
        if (!data || data.value === null || data.value === undefined) {
          setShowOnboarding(true);
        }
      } catch (error) {
        console.error("Error checking onboarding status:", error);
      }
    }

    checkOnboarding();
  }, []);

  const handleOnboardingComplete = async () => {
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "hasSeenOnboarding", value: "true" }),
      });
    } catch (error) {
      console.error("Error saving onboarding status:", error);
    }
    setShowOnboarding(false);
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  const currentPeriod = { month: currentMonth, year: currentYear };
  const monthName = nameOfMonth(currentPeriod);
  const previousMonthName = nameOfMonth(shiftMonth(currentPeriod, -1));
  const monthQuery = `month=${currentMonth}&year=${currentYear}`;
  const categoryLink = (categoryId: string) => `/transactions?categoryId=${categoryId}&${monthQuery}`;

  const categories = data?.categoryBreakdown ?? [];
  const monthlyData = data?.monthlyData ?? [];
  // A API devolve os meses em ordem, terminando no atual.
  const monthlySpending = monthlyData.map((item, index) => ({
    ...shiftMonth(currentPeriod, index - monthlyData.length + 1),
    value: item.expense,
  }));
  const budgets = [...(data?.allBudgets ?? [])].sort((a, b) => b.percentage - a.percentage);
  const hasInstallmentAlerts =
    installmentAlerts && installmentAlerts.ending.length + installmentAlerts.starting.length > 0;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="page-title">
          Visão do mês{" "}
          <span className="whitespace-nowrap font-normal text-muted-foreground">
            {monthName} de {currentYear}
          </span>
        </h1>
        <Button asChild variant="outline" size="sm" className="min-h-11 shrink-0 md:min-h-8">
          <Link href="/transactions?new=true">
            <Plus className="mr-1.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Adicionar
          </Link>
        </Button>
      </div>

      <FinancialHealthSection
        income={data?.summary.income || 0}
        expense={data?.summary.expense || 0}
        onNavigate={(filter) => router.push(`/transactions?${filter}&${monthQuery}`)}
      />

      <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Section>
          <SectionHeader>
            <SectionTitle>Para onde foi</SectionTitle>
          </SectionHeader>
          {categories.length > 0 ? (
            <ComparisonList
              items={categories.map((category) => ({
                id: category.categoryId,
                name: category.categoryName,
                value: category.total,
                previous: category.previousTotal,
                icon: <CategoryIcon name={category.categoryName} />,
                href: categoryLink(category.categoryId),
              }))}
              previousLabel={`${previousMonthName} inteiro`}
              differenceLabel={`Contra ${previousMonthName.slice(0, 3)}.`}
            />
          ) : (
            <EmptyState title="Nenhuma despesa neste mês" />
          )}
        </Section>

        <div className="min-w-0 space-y-8">
          <Section>
            <SectionHeader>
              <SectionTitle>Gasto nos últimos {monthlySpending.length || 6} meses</SectionTitle>
            </SectionHeader>
            {monthlySpending.length > 0 ? (
              <MonthlyBars months={monthlySpending} selected={currentPeriod} />
            ) : (
              <EmptyState title="Sem dados para exibir" />
            )}
          </Section>
          <IncomeSplit
            income={data?.summary.income || 0}
            expense={data?.summary.expense || 0}
            fixedExpensesTotal={data?.fixedExpensesTotal || 0}
            installmentsTotal={data?.installmentsTotal || 0}
          />
        </div>
      </div>

      {projection && projection.income > 0 && projection.pendingItems.length > 0 && (
        <ProjectionSection projection={projection} />
      )}

      {budgets.length > 0 && (
        <Section>
          <SectionHeader>
            <SectionTitle>Orçamentos</SectionTitle>
          </SectionHeader>
          <List className="md:grid md:grid-cols-2 md:gap-x-14">
            {budgets.map((budget) => (
              <ListRow
                key={budget.categoryId}
                href={categoryLink(budget.categoryId)}
                leading={<CategoryIcon name={budget.categoryName} />}
                title={budget.categoryName}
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
        </Section>
      )}

      <div className="grid gap-x-14 gap-y-8 md:grid-cols-2">
        {unusualTransactions.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>Gastos incomuns</SectionTitle>
              <SectionDescription>Mais que o dobro da média da categoria</SectionDescription>
            </SectionHeader>
            <List>
              {unusualTransactions.slice(0, 3).map((transaction) => (
                <ListRow
                  key={transaction.id}
                  href={transaction.categoryId ? categoryLink(transaction.categoryId) : undefined}
                  title={transaction.description}
                  description={`Média de ${formatCurrency(transaction.categoryAverage)}`}
                  value={<Money value={transaction.amount} currency={false} />}
                  valueDescription={`+${transaction.exceedsBy.toFixed(0)}%`}
                />
              ))}
            </List>
          </Section>
        )}

        {duplicates.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>Possíveis cobranças duplicadas</SectionTitle>
            </SectionHeader>
            <List>
              {duplicates.map((group, index) => (
                <ListRow
                  key={index}
                  title={group.merchant}
                  description={group.transactions.map((item) => shortDate(item.date)).join(", ")}
                  value={<Money value={group.amount} currency={false} />}
                  valueDescription={`${group.count} vezes`}
                />
              ))}
            </List>
          </Section>
        )}

        {hasInstallmentAlerts && (
          <Section>
            <SectionHeader>
              <SectionTitle>Parcelas que mudam</SectionTitle>
            </SectionHeader>
            <List>
              {installmentAlerts.ending.map((alert, index) => (
                <ListRow
                  key={`ending-${index}`}
                  title={alert.description}
                  description={`Termina, ${alert.currentInstallment} de ${alert.totalInstallments}`}
                  value={<Money value={alert.monthlyAmount} currency={false} />}
                  valueDescription="por mês"
                />
              ))}
              {installmentAlerts.starting.map((alert, index) => (
                <ListRow
                  key={`starting-${index}`}
                  title={alert.description}
                  description={`Nova, até ${new Date(alert.endDate).toLocaleDateString("pt-BR", { month: "short", year: "numeric" })}`}
                  value={<Money value={alert.monthlyAmount} currency={false} />}
                  valueDescription="por mês"
                />
              ))}
            </List>
          </Section>
        )}

        {debtAlerts.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>Endividamento no cartão</SectionTitle>
            </SectionHeader>
            <List>
              {debtAlerts.map((alert, index) => (
                <li key={index} className="space-y-1 border-t py-3">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="truncate font-medium">{alert.origin}</span>
                    <Money value={alert.totalCarried} currency={false} className="font-medium" />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-warning">
                      {alert.severity === "critical" ? "Crítico" : "Atenção"}
                    </span>
                    , {alert.consecutiveMonths} meses seguidos. {alert.recommendation}
                  </p>
                </li>
              ))}
            </List>
          </Section>
        )}

        <Section>
          <SectionHeader>
            <SectionTitle>Despesas fixas</SectionTitle>
          </SectionHeader>
          {data?.fixedExpenses && data.fixedExpenses.length > 0 ? (
            <List>
              {data.fixedExpenses.slice(0, 5).map((expense) => (
                <ListRow
                  key={expense.id}
                  href={`/transactions?isFixed=true&${monthQuery}`}
                  leading={<CategoryIcon name={expense.category?.name} />}
                  title={expense.description}
                  value={<Money value={expense.amount} sign="never" currency={false} />}
                />
              ))}
            </List>
          ) : (
            <EmptyState title="Nenhuma despesa fixa cadastrada" />
          )}
        </Section>

        <Section>
          <SectionHeader>
            <SectionTitle>Próximas parcelas</SectionTitle>
          </SectionHeader>
          {data?.upcomingInstallments && data.upcomingInstallments.length > 0 ? (
            <List>
              {data.upcomingInstallments.slice(0, 5).map((installment) => (
                <ListRow
                  key={installment.id}
                  href={`/transactions?isInstallment=true&${monthQuery}`}
                  leading={shortDate(installment.date)}
                  title={installment.description}
                  value={<Money value={installment.amount} sign="never" currency={false} />}
                />
              ))}
            </List>
          ) : (
            <EmptyState title="Nenhuma parcela futura" />
          )}
        </Section>

        {cardScores.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>Saúde dos cartões</SectionTitle>
              <SectionDescription>Nota de 0 a 100</SectionDescription>
            </SectionHeader>
            <List>
              {cardScores.map((card) => (
                <li key={card.origin} className="flex items-start justify-between gap-4 border-t py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{card.origin}</p>
                    <p className="text-xs text-muted-foreground">{card.recommendation}</p>
                  </div>
                  <span className="font-medium">{card.score}</span>
                </li>
              ))}
            </List>
          </Section>
        )}

        {financialScore && (
          <Section>
            <SectionHeader>
              <SectionTitle>Saúde financeira: {financialScore.score} de 100</SectionTitle>
            </SectionHeader>
            <List>
              {Object.entries(financialScore.factors).map(([key, factor]) => (
                <li key={key} className="space-y-2 border-t py-3">
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">{factor.description}</span>
                    <span className="font-medium">{factor.score}</span>
                  </div>
                  <ComparisonBar value={factor.score} max={100} />
                </li>
              ))}
            </List>
          </Section>
        )}

        {data?.savingsGoal && (
          <Section>
            <SectionHeader className="flex-row items-center justify-between">
              <SectionTitle>Meta de economia</SectionTitle>
              <Link href="/settings" className="text-[13px] font-medium text-muted-foreground hover:text-foreground">
                Editar meta
              </Link>
            </SectionHeader>
            <div className="space-y-2 border-t py-3">
              <div className="flex items-baseline justify-between gap-4">
                <Money value={data.savingsGoal.current} className="text-xl font-semibold" />
                <span className="text-[13px] text-muted-foreground">
                  de {formatCurrency(data.savingsGoal.goal)}
                </span>
              </div>
              <ComparisonBar value={data.savingsGoal.percentage ?? 0} max={100} />
              <p className="text-xs text-muted-foreground">
                {data.savingsGoal.isAchieved
                  ? "Meta atingida"
                  : `${Math.max(0, data.savingsGoal.percentage ?? 0).toFixed(0)}% da meta`}
              </p>
            </div>
          </Section>
        )}

        {permissions.canViewInvestments && <InvestmentDashboardCard />}
      </div>

      <OnboardingModal open={showOnboarding} onComplete={handleOnboardingComplete} />
    </div>
  );
}

function shortDate(date: string | Date): string {
  return new Date(date)
    .toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })
    .replace(" de ", " ")
    .replace(".", "");
}
