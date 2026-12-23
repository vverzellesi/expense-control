"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import { Plus, TrendingUp, TrendingDown, AlertCircle, AlertTriangle, PiggyBank, Target, Zap, Calculator, ChevronDown, ChevronUp, Bell, CreditCard, Activity } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CategoryPieChart } from "@/components/Charts/CategoryPieChart";
import { MonthlyBarChart } from "@/components/Charts/MonthlyBarChart";
import { OnboardingModal } from "@/components/onboarding/OnboardingModal";
import { InvestmentDashboardCard } from "@/components/InvestmentDashboardCard";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { FinancialHealthSection } from "@/components/FinancialHealthSection";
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

function getProjectionColor(percentage: number): { text: string; bar: string } {
  if (percentage < 70) return { text: "text-positive", bar: "[&>div]:bg-primary" };
  if (percentage <= 90) return { text: "text-warning", bar: "[&>div]:bg-warning" };
  return { text: "text-destructive", bar: "[&>div]:bg-destructive" };
}

function ProjectionCard({ projection }: { projection: ProjectionResult }) {
  const [expanded, setExpanded] = useState(false);
  const colors = getProjectionColor(projection.projectedPercentage);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <Calculator className="h-5 w-5 text-muted-foreground" />
          Projeção do Mês
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-muted-foreground">Projeção vs Receita</span>
              <span className={`text-sm font-semibold ${colors.text}`}>
                {projection.projectedPercentage.toFixed(0)}%
              </span>
            </div>
            <Progress
              value={Math.min(projection.projectedPercentage, 100)}
              className={`h-3 ${colors.bar}`}
            />
          </div>

          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-xs text-muted-foreground">Atual</div>
              <div className="text-sm font-semibold">{formatCurrency(projection.currentExpenses)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Pendente</div>
              <div className="text-sm font-semibold">{formatCurrency(projection.pendingTotal)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Projeção</div>
              <div className={`text-sm font-semibold ${colors.text}`}>{formatCurrency(projection.projectedTotal)}</div>
            </div>
          </div>

          {projection.pendingItems.length > 0 && (
            <div>
              <button
                onClick={() => setExpanded(!expanded)}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                {projection.pendingItems.length} item(ns) pendente(s)
              </button>
              {expanded && (
                <div className="mt-2 space-y-2">
                  {projection.pendingItems.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between rounded-md bg-muted/60 p-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary" className="text-xs">
                          {item.type === "recurring" ? "Fixo" : "Parcela"}
                        </Badge>
                        <span className="text-sm">{item.description}</span>
                      </div>
                      <span className="text-sm font-medium">
                        {formatCurrency(item.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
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

  function navigateTo(path: string) {
    router.push(path);
  }

  function clickable(handler: () => void) {
    return {
      role: "button" as const,
      tabIndex: 0,
      onClick: handler,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handler();
        }
      },
    };
  }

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
      <div className="flex h-full items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  const monthName = currentDate.toLocaleDateString("pt-BR", { month: "long" });

  return (
    <div className="space-y-6 px-4 md:px-6 overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="text-muted-foreground capitalize">{monthName} {currentYear}</p>
        </div>
        <Link href="/transactions?new=true" className="w-full sm:w-auto">
          <Button className="w-full sm:w-auto min-h-[44px]">
            <Plus className="mr-2 h-4 w-4" />
            Nova Transação
          </Button>
        </Link>
      </div>

      {/* 1. Financial Health Section */}
      <FinancialHealthSection
        income={data?.summary.income || 0}
        expense={data?.summary.expense || 0}
        fixedExpensesTotal={data?.fixedExpensesTotal || 0}
        installmentsTotal={data?.installmentsTotal || 0}
        onNavigate={(filter) => router.push(`/transactions?${filter}&month=${currentMonth}&year=${currentYear}`)}
      />

      {/* 2. Charts - Visual overview */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Despesas por Categoria</CardTitle>
          </CardHeader>
          <CardContent>
            {data?.categoryBreakdown && data.categoryBreakdown.length > 0 ? (
              <CategoryPieChart
                data={data.categoryBreakdown}
                onCategoryClick={(categoryId) => router.push(`/transactions?categoryId=${categoryId}&month=${currentMonth}&year=${currentYear}`)}
              />
            ) : (
              <div className="flex h-64 items-center justify-center text-muted-foreground">
                Nenhuma despesa neste mês
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Últimos 6 Meses</CardTitle>
          </CardHeader>
          <CardContent>
            {data?.monthlyData && data.monthlyData.length > 0 ? (
              <MonthlyBarChart data={data.monthlyData} />
            ) : (
              <div className="flex h-64 items-center justify-center text-muted-foreground">
                Sem dados para exibir
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Projection Card */}
      {projection && projection.income > 0 && (
        <ProjectionCard projection={projection} />
      )}

      {/* 3. Alerts Section - High priority items need immediate attention */}
      {data?.budgetAlerts && data.budgetAlerts.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning" />
              Alertas de Orçamento
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.budgetAlerts.map((alert) => (
                <div
                  key={alert.categoryId}
                  className="rounded-md bg-muted/60 p-3 cursor-pointer transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  {...clickable(() => navigateTo(`/transactions?categoryId=${alert.categoryId}&month=${currentMonth}&year=${currentYear}`))}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: alert.categoryColor }}
                      />
                      <span className="font-medium">{alert.categoryName}</span>
                    </div>
                    <span className={`text-sm font-semibold ${
                      alert.isOver ? "text-destructive" : "text-warning"
                    }`}>
                      {alert.percentage.toFixed(0)}%
                    </span>
                  </div>
                  <div className="mt-2">
                    <Progress
                      value={Math.min(alert.percentage, 100)}
                      className={`h-2 ${
                        alert.isOver ? "[&>div]:bg-destructive" : "[&>div]:bg-warning"
                      }`}
                    />
                  </div>
                  <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                    <span>{formatCurrency(alert.spent)} gastos</span>
                    <span>Limite: {formatCurrency(alert.budgetAmount)}</span>
                  </div>
                  {alert.isOver && (
                    <div className="mt-1 text-xs text-destructive">
                      Excedido em {formatCurrency(alert.spent - alert.budgetAmount)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {unusualTransactions.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-warning" />
              Gastos Incomuns
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3 text-sm text-muted-foreground">
              Transações que excedem 2x a média mensal da categoria
            </p>
            <div className="space-y-2">
              {unusualTransactions.slice(0, 3).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-md bg-muted/60 p-3 cursor-pointer transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  {...clickable(() => { if (t.categoryId) navigateTo(`/transactions?categoryId=${t.categoryId}&month=${currentMonth}&year=${currentYear}`); })}
                >
                  <div className="flex items-center gap-2">
                    {t.categoryColor && (
                      <div
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: t.categoryColor }}
                      />
                    )}
                    <div>
                      <span className="font-medium">{t.description}</span>
                      <div className="text-xs text-muted-foreground">
                        Média: {formatCurrency(t.categoryAverage)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold">
                      {formatCurrency(t.amount)}
                    </div>
                    <Badge variant="warning" className="text-xs">
                      +{t.exceedsBy.toFixed(0)}%
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Installment Alerts Card */}
      {installmentAlerts && (installmentAlerts.ending?.length > 0 || installmentAlerts.starting?.length > 0) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-info" />
              Alertas de Parcelas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex gap-4 mb-4 text-sm">
              {installmentAlerts.ending.length > 0 && (
                <div className="flex-1 rounded-md bg-muted/60 p-3 text-center">
                  <div className="text-positive font-semibold">
                    {formatCurrency(installmentAlerts.ending.reduce((s, a) => s + a.monthlyAmount, 0))}/mês
                  </div>
                  <div className="text-xs text-muted-foreground">{installmentAlerts.ending.length} parcela(s) terminando — libera</div>
                </div>
              )}
              {installmentAlerts.starting.length > 0 && (
                <div className="flex-1 rounded-md bg-muted/60 p-3 text-center">
                  <div className="font-semibold">
                    {formatCurrency(installmentAlerts.starting.reduce((s, a) => s + a.monthlyAmount, 0))}/mês
                  </div>
                  <div className="text-xs text-muted-foreground">{installmentAlerts.starting.length} parcela(s) nova(s) — compromete</div>
                </div>
              )}
            </div>
            <div className="space-y-3">
              {installmentAlerts.ending.map((alert, idx) => (
                <div
                  key={`ending-${idx}`}
                  className="rounded-md bg-muted/60 p-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant="positive" className="text-xs">Termina</Badge>
                      <span className="text-sm font-medium">{alert.description}</span>
                    </div>
                    <span className="text-sm text-muted-foreground">
                      {alert.currentInstallment}/{alert.totalInstallments}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Libera {formatCurrency(alert.monthlyAmount)}/mês
                    {alert.categoryName && <span className="text-muted-foreground"> ({alert.categoryName})</span>}
                  </p>
                </div>
              ))}
              {installmentAlerts.starting.map((alert, idx) => (
                <div
                  key={`starting-${idx}`}
                  className="rounded-md bg-muted/60 p-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant="info" className="text-xs">Nova</Badge>
                      <span className="text-sm font-medium">{alert.description}</span>
                    </div>
                    <span className="text-sm text-muted-foreground">
                      1/{alert.totalInstallments}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Compromete {formatCurrency(alert.monthlyAmount)}/mês até{" "}
                    {new Date(alert.endDate).toLocaleDateString("pt-BR", { month: "short", year: "numeric" })}
                    {alert.categoryName && <span className="text-muted-foreground"> ({alert.categoryName})</span>}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Debt Alert Card */}
      {debtAlerts.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className={`h-5 w-5 ${debtAlerts.some(a => a.severity === "critical") ? "text-destructive" : "text-warning"}`} />
              Alerta de Endividamento
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {debtAlerts.map((alert, idx) => (
                <div
                  key={idx}
                  className="rounded-md bg-muted/60 p-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{alert.origin}</span>
                      <Badge
                        variant={alert.severity === "critical" ? "destructive" : "warning"}
                      >
                        {alert.severity === "critical" ? "Crítico" : "Atenção"}
                      </Badge>
                    </div>
                    <span className="text-sm text-muted-foreground">
                      {alert.consecutiveMonths} meses seguidos
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Valor acumulado: {formatCurrency(alert.totalCarried)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {alert.recommendation}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Duplicate Charges Card */}
      {duplicates.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-warning" />
              Possíveis Cobranças Duplicadas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {duplicates.map((group, idx) => (
                <div
                  key={idx}
                  className="rounded-md bg-muted/60 p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{group.merchant}</span>
                    <Badge variant="secondary" className="text-xs">
                      {group.count}x
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Cobrado {group.count}x por {formatCurrency(group.amount)}
                  </p>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {group.transactions.map((t, i) => (
                      <span key={t.id}>
                        {i > 0 && " | "}
                        {new Date(t.date).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 5. Category Variation - Relates to pie chart */}
      {data?.categoryBreakdown && data.categoryBreakdown.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-muted-foreground" />
              Variação por Categoria
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {data.categoryBreakdown.map((category) => (
                <div
                  key={category.categoryId}
                  className="flex items-center justify-between rounded-md bg-muted/50 p-3 cursor-pointer transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  {...clickable(() => navigateTo(`/transactions?categoryId=${category.categoryId}&month=${currentMonth}&year=${currentYear}`))}
                >
                  <div className="flex items-center gap-2">
                    <div
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: category.categoryColor }}
                    />
                    <div>
                      <span className="text-sm font-medium">{category.categoryName}</span>
                      <div className="text-xs text-muted-foreground">
                        {formatCurrency(category.total)}
                      </div>
                    </div>
                  </div>
                  {category.changePercentage !== null ? (
                    <Badge
                      variant={category.changePercentage <= 0 ? "positive" : "warning"}
                    >
                      {category.changePercentage <= 0 ? (
                        <TrendingDown className="mr-1 h-3 w-3" />
                      ) : (
                        <TrendingUp className="mr-1 h-3 w-3" />
                      )}
                      {category.changePercentage >= 0 ? "+" : ""}
                      {category.changePercentage.toFixed(0)}%
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-xs">
                      Novo
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 10. Card Score - Per-card health */}
      {cardScores.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-muted-foreground" />
              Saúde dos Cartões
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {cardScores.map((card) => {
                const color =
                  card.level === "healthy"
                    ? "bg-primary"
                    : card.level === "warning"
                    ? "bg-warning"
                    : "bg-destructive";
                return (
                  <div
                    key={card.origin}
                    className="flex items-center justify-between rounded-md bg-muted/50 p-3"
                  >
                    <div className="flex items-center gap-3">
                      <span className={`h-3 w-3 rounded-full ${color}`} />
                      <div>
                        <span className="text-sm font-medium">{card.origin}</span>
                        <p className="text-xs text-muted-foreground">{card.recommendation}</p>
                      </div>
                    </div>
                    <span className="text-lg font-bold">{card.score}</span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 11. Financial Score - Overall health */}
      {financialScore && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-muted-foreground" />
              Saúde Financeira
              <span className={`ml-2 metric-value ${
                financialScore.level === "healthy"
                  ? "text-primary"
                  : financialScore.level === "warning"
                  ? "text-warning"
                  : "text-destructive"
              }`}>
                {financialScore.score}
              </span>
              <span className={`h-3 w-3 rounded-full ${
                financialScore.level === "healthy"
                  ? "bg-primary"
                  : financialScore.level === "warning"
                  ? "bg-warning"
                  : "bg-destructive"
              }`} />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(financialScore.factors).map(([key, factor]) => (
                <div key={key} className="rounded-md bg-muted/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{factor.description}</span>
                    <span className={`text-sm font-semibold ${
                      factor.score >= 70
                        ? "text-primary"
                        : factor.score >= 40
                        ? "text-warning"
                        : "text-destructive"
                    }`}>
                      {factor.score}
                    </span>
                  </div>
                  <Progress
                    value={factor.score}
                    className={`mt-2 h-2 ${
                      factor.score >= 70
                        ? "[&>div]:bg-primary"
                        : factor.score >= 40
                        ? "[&>div]:bg-warning"
                        : "[&>div]:bg-destructive"
                    }`}
                  />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 7. Budget Progress Cards - Detailed budget tracking */}
      {data?.allBudgets && data.allBudgets.length > 0 && (
        <div>
          <h2 className="section-title mb-3">Metas por Categoria</h2>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {data.allBudgets.map((budget) => (
              <Card
                key={budget.categoryId}
                className="cursor-pointer transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                {...clickable(() => navigateTo(`/transactions?categoryId=${budget.categoryId}&month=${currentMonth}&year=${currentYear}`))}
              >
                <CardContent className="!p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: budget.categoryColor }}
                    />
                    <span className="text-sm font-medium truncate">{budget.categoryName}</span>
                  </div>
                  <Progress
                    value={Math.min(budget.percentage, 100)}
                    className={`h-2 ${
                      budget.isOver
                        ? "[&>div]:bg-destructive"
                        : budget.percentage >= 80
                        ? "[&>div]:bg-warning"
                        : "[&>div]:bg-primary"
                    }`}
                  />
                  <div className="mt-2 flex justify-between text-xs">
                    <span className={budget.isOver ? "text-destructive font-medium" : "text-muted-foreground"}>
                      {formatCurrency(budget.spent)}
                    </span>
                    <span className="text-muted-foreground">
                      {formatCurrency(budget.budgetAmount)}
                    </span>
                  </div>
                  <div className={`text-xs mt-1 ${
                    budget.isOver
                      ? "text-destructive"
                      : budget.percentage >= 80
                      ? "text-warning"
                      : "text-muted-foreground"
                  }`}>
                    {budget.percentage.toFixed(0)}% utilizado
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* 8. Fixed Expenses & Upcoming Installments - Recurring items */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Despesas Fixas</CardTitle>
          </CardHeader>
          <CardContent>
            {data?.fixedExpenses && data.fixedExpenses.length > 0 ? (
              <div className="space-y-3">
                {data.fixedExpenses.slice(0, 5).map((expense) => (
                  <div
                    key={expense.id}
                    className="flex items-center justify-between cursor-pointer hover:bg-muted rounded-lg p-1 -m-1 transition-all"
                    {...clickable(() => navigateTo(`/transactions?isFixed=true&month=${currentMonth}&year=${currentYear}`))}
                  >
                    <div className="flex items-center gap-2">
                      {expense.category && (
                        <div
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: expense.category.color }}
                        />
                      )}
                      <span className="text-sm">{expense.description}</span>
                    </div>
                    <span className="text-sm font-medium">
                      {formatCurrency(Math.abs(expense.amount))}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">
                Nenhuma despesa fixa cadastrada
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-muted-foreground" />
              Parcelas Futuras
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data?.upcomingInstallments && data.upcomingInstallments.length > 0 ? (
              <div className="space-y-3">
                {data.upcomingInstallments.slice(0, 5).map((installment) => (
                  <div
                    key={installment.id}
                    className="flex items-center justify-between cursor-pointer hover:bg-muted rounded-lg p-1 -m-1 transition-all"
                    {...clickable(() => navigateTo(`/transactions?isInstallment=true&month=${currentMonth}&year=${currentYear}`))}
                  >
                    <div>
                      <span className="text-sm">{installment.description}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {new Date(installment.date).toLocaleDateString("pt-BR", {
                          month: "short",
                        })}
                      </span>
                    </div>
                    <span className="text-sm font-medium">
                      {formatCurrency(Math.abs(installment.amount))}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">
                Nenhuma parcela futura
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 9. Savings Goal */}
      {data?.savingsGoal && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <PiggyBank className="h-5 w-5 text-muted-foreground" />
              Meta de Economia
              {data.savingsGoal.isAchieved && (
                <span className="ml-2 rounded-full bg-positive-soft px-2 py-0.5 text-xs font-medium text-positive">
                  Atingida!
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-end gap-4">
              <div className="flex-1">
                <div className={`metric-value ${
                  data.savingsGoal.current >= 0 ? "text-positive" : "text-destructive"
                }`}>
                  {formatCurrency(data.savingsGoal.current)}
                </div>
                <div className="mt-1 text-sm text-muted-foreground">
                  de {formatCurrency(data.savingsGoal.goal)} meta
                </div>
                <div className="mt-3">
                  <Progress
                    value={Math.max(0, Math.min(data.savingsGoal.percentage || 0, 100))}
                    className={`h-3 ${
                      data.savingsGoal.isAchieved
                        ? "[&>div]:bg-positive"
                        : "[&>div]:bg-primary"
                    }`}
                  />
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {data.savingsGoal.percentage !== null
                    ? `${Math.max(0, data.savingsGoal.percentage).toFixed(0)}% da meta`
                    : "0% da meta"}
                </div>
              </div>
              <Link href="/settings">
                <Button variant="outline" size="sm">
                  <Target className="mr-2 h-4 w-4" />
                  Editar Meta
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 10. Investments Card */}
      {permissions.canViewInvestments && <InvestmentDashboardCard />}

      {/* Onboarding Modal */}
      <OnboardingModal
        open={showOnboarding}
        onComplete={handleOnboardingComplete}
      />
    </div>
  );
}
