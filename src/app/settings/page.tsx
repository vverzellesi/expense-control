"use client";

import { addMonths, format } from "date-fns";
import { ruleFor, type CardRule } from "@/lib/card-cycle";
import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle, SectionDescription } from "@/components/ui/section";
import { CategoryIcon } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/components/ui/use-toast";
import { formatCurrency } from "@/lib/utils";
import { Plus, Trash2, Target, Tag, PiggyBank, CheckCircle, XCircle, History, Wallet, Pencil, Layers, MessageCircle, Users } from "lucide-react";
import { SpaceFamiliaTab } from "@/components/SpaceFamiliaTab";
import type { Category, Budget, CategoryRule, SavingsHistory, Origin, CategoryTag } from "@/types";

interface BudgetWithCategory extends Budget {
  category: Category;
}

interface RuleWithCategory extends CategoryRule {
  category: Category;
}

interface TagWithCategory extends CategoryTag {
  category: Category;
}

function nextDueMonth(card: Origin) {
  const today = new Date();
  const month = format(today, "yyyy-MM");
  const { dueDateDay } = ruleFor(card, month);
  return dueDateDay && today.getDate() > dueDateDay ? format(addMonths(today, 1), "yyyy-MM") : month;
}

function describeCycle(rule: CardRule) {
  return `Fecha dia ${rule.billingCycleDay ?? "—"} · Vence dia ${rule.dueDateDay ?? "—"}`;
}

export default function SettingsPage() {
  const { toast } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [budgets, setBudgets] = useState<BudgetWithCategory[]>([]);
  const [rules, setRules] = useState<RuleWithCategory[]>([]);
  const [loading, setLoading] = useState(true);

  // Budget form
  const [budgetCategoryId, setBudgetCategoryId] = useState("");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetSaving, setBudgetSaving] = useState(false);

  // Rule form
  const [ruleKeyword, setRuleKeyword] = useState("");
  const [ruleCategoryId, setRuleCategoryId] = useState("");
  const [ruleSaving, setRuleSaving] = useState(false);

  // Category tags
  const [categoryTags, setCategoryTags] = useState<TagWithCategory[]>([]);

  // Tag form
  const [tagName, setTagName] = useState("");
  const [tagKeywords, setTagKeywords] = useState("");
  const [tagCategoryId, setTagCategoryId] = useState("");
  const [tagSaving, setTagSaving] = useState(false);

  // Delete confirmation
  const [deletingBudgetId, setDeletingBudgetId] = useState<string | null>(null);
  const [deletingRuleId, setDeletingRuleId] = useState<string | null>(null);
  const [deletingTagId, setDeletingTagId] = useState<string | null>(null);

  // Origins
  const [origins, setOrigins] = useState<Origin[]>([]);
  const [newOriginName, setNewOriginName] = useState("");
  const [originSaving, setOriginSaving] = useState(false);
  const [editingOrigin, setEditingOrigin] = useState<Origin | null>(null);
  const [editOriginName, setEditOriginName] = useState("");
  const [deletingOrigin, setDeletingOrigin] = useState<Origin | null>(null);
  const [newOriginType, setNewOriginType] = useState<string>("OTHER");
  const [newOriginCreditLimit, setNewOriginCreditLimit] = useState("");
  const [newOriginRotativo, setNewOriginRotativo] = useState("");
  const [newOriginParcelamento, setNewOriginParcelamento] = useState("");
  const [newOriginCet, setNewOriginCet] = useState("");
  const [newOriginBillingDay, setNewOriginBillingDay] = useState("");
  const [newOriginDueDay, setNewOriginDueDay] = useState("");
  const [editOriginType, setEditOriginType] = useState<string>("OTHER");
  const [editOriginCreditLimit, setEditOriginCreditLimit] = useState("");
  const [editOriginRotativo, setEditOriginRotativo] = useState("");
  const [editOriginParcelamento, setEditOriginParcelamento] = useState("");
  const [editOriginCet, setEditOriginCet] = useState("");
  const [cycleFrom, setCycleFrom] = useState("");
  const [correctCycle, setCorrectCycle] = useState(false);
  const [cycleEdits, setCycleEdits] = useState<Partial<CardRule>>({});
  const originalCycle = editingOrigin ? ruleFor(editingOrigin, cycleFrom) : null;
  const cycle = { ...originalCycle, ...cycleEdits };
  const cycleChanged = cycle.billingCycleDay !== originalCycle?.billingCycleDay ||
    cycle.dueDateDay !== originalCycle?.dueDateDay;

  function selectCycle(month: string) {
    setCycleFrom(month);
    setCycleEdits({});
  }

  // Current month spending
  const [spending, setSpending] = useState<Record<string, number>>({});

  // Savings goal
  const [savingsGoal, setSavingsGoal] = useState("");
  const [savingsGoalSaving, setSavingsGoalSaving] = useState(false);

  // Savings history
  const [savingsHistory, setSavingsHistory] = useState<SavingsHistory[]>([]);

  // Telegram
  const [telegramStatus, setTelegramStatus] = useState<{
    linked: boolean;
    chatId?: string;
    linkedAt?: string;
  } | null>(null);
  const [telegramLink, setTelegramLink] = useState<string | null>(null);
  const [telegramLoading, setTelegramLoading] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      setLoading(true);
      const [categoriesRes, budgetsRes, rulesRes, savingsGoalRes, savingsHistoryRes, originsRes, tagsRes] = await Promise.all([
        fetch("/api/categories"),
        fetch("/api/budgets"),
        fetch("/api/rules"),
        fetch("/api/settings?key=savingsGoal"),
        fetch("/api/savings-history?limit=12"),
        fetch("/api/origins"),
        fetch("/api/category-tags"),
      ]);

      const categoriesData = await categoriesRes.json();
      const budgetsData = await budgetsRes.json();
      const rulesData = await rulesRes.json();
      const savingsGoalData = await savingsGoalRes.json();
      const savingsHistoryData = await savingsHistoryRes.json();
      const originsData = await originsRes.json();
      const tagsData = await tagsRes.json();

      setCategories(categoriesData);
      setBudgets(budgetsData);
      setRules(rulesData);
      if (savingsGoalData?.value) {
        setSavingsGoal(savingsGoalData.value);
      }
      setSavingsHistory(savingsHistoryData || []);
      setOrigins(originsData || []);
      setCategoryTags(tagsData || []);

      // Fetch Telegram link status
      try {
        const telegramRes = await fetch("/api/telegram/link");
        const telegramData = await telegramRes.json();
        setTelegramStatus(telegramData);
      } catch {
        setTelegramStatus({ linked: false });
      }

      // Fetch current month spending
      const now = new Date();
      const summaryRes = await fetch(
        `/api/summary?month=${now.getMonth() + 1}&year=${now.getFullYear()}`
      );
      const summaryData = await summaryRes.json();

      const spendingMap: Record<string, number> = {};
      summaryData.categoryBreakdown?.forEach(
        (item: { categoryId: string; total: number }) => {
          spendingMap[item.categoryId] = item.total;
        }
      );
      setSpending(spendingMap);
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveBudget(e: React.FormEvent) {
    e.preventDefault();

    if (!budgetCategoryId || !budgetAmount) {
      toast({
        title: "Erro",
        description: "Selecione uma categoria e informe o valor",
        variant: "destructive",
      });
      return;
    }

    setBudgetSaving(true);

    try {
      const res = await fetch("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: budgetCategoryId,
          amount: parseFloat(budgetAmount),
          isActive: true,
        }),
      });

      if (!res.ok) throw new Error();

      toast({
        title: "Sucesso",
        description: "Orçamento salvo com sucesso",
      });

      setBudgetCategoryId("");
      setBudgetAmount("");
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao salvar orçamento",
        variant: "destructive",
      });
    } finally {
      setBudgetSaving(false);
    }
  }

  async function handleToggleBudget(budget: BudgetWithCategory) {
    try {
      await fetch("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: budget.categoryId,
          amount: budget.amount,
          isActive: !budget.isActive,
        }),
      });
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao atualizar orçamento",
        variant: "destructive",
      });
    }
  }

  async function handleDeleteBudget() {
    if (!deletingBudgetId) return;

    try {
      await fetch(`/api/budgets?id=${deletingBudgetId}`, {
        method: "DELETE",
      });
      setDeletingBudgetId(null);
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao excluir orçamento",
        variant: "destructive",
      });
    }
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();

    if (!ruleKeyword || !ruleCategoryId) {
      toast({
        title: "Erro",
        description: "Informe a palavra-chave e selecione uma categoria",
        variant: "destructive",
      });
      return;
    }

    setRuleSaving(true);

    try {
      const res = await fetch("/api/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keyword: ruleKeyword,
          categoryId: ruleCategoryId,
        }),
      });

      if (!res.ok) throw new Error();

      toast({
        title: "Sucesso",
        description: "Regra criada com sucesso",
      });

      setRuleKeyword("");
      setRuleCategoryId("");
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao criar regra",
        variant: "destructive",
      });
    } finally {
      setRuleSaving(false);
    }
  }

  async function handleDeleteRule() {
    if (!deletingRuleId) return;

    try {
      await fetch(`/api/rules?id=${deletingRuleId}`, {
        method: "DELETE",
      });
      setDeletingRuleId(null);
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao excluir regra",
        variant: "destructive",
      });
    }
  }

  async function handleSaveTag(e: React.FormEvent) {
    e.preventDefault();

    if (!tagName.trim() || !tagKeywords.trim() || !tagCategoryId) {
      toast({
        title: "Erro",
        description: "Preencha todos os campos",
        variant: "destructive",
      });
      return;
    }

    setTagSaving(true);

    try {
      const res = await fetch("/api/category-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tagName.trim(),
          keywords: tagKeywords.trim().toLowerCase(),
          categoryId: tagCategoryId,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Erro ao criar tag");
      }

      toast({
        title: "Sucesso",
        description: "Tag criada com sucesso",
      });
      setTagName("");
      setTagKeywords("");
      setTagCategoryId("");
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: error instanceof Error ? error.message : "Erro ao criar tag",
        variant: "destructive",
      });
    } finally {
      setTagSaving(false);
    }
  }

  async function handleDeleteTag() {
    if (!deletingTagId) return;

    try {
      await fetch(`/api/category-tags/${deletingTagId}`, {
        method: "DELETE",
      });

      toast({
        title: "Sucesso",
        description: "Tag excluída com sucesso",
      });
      setDeletingTagId(null);
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao excluir tag",
        variant: "destructive",
      });
    }
  }

  async function handleSaveSavingsGoal(e: React.FormEvent) {
    e.preventDefault();

    setSavingsGoalSaving(true);

    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "savingsGoal",
          value: savingsGoal,
        }),
      });

      if (!res.ok) throw new Error();

      toast({
        title: "Sucesso",
        description: "Meta de economia salva com sucesso",
      });
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao salvar meta de economia",
        variant: "destructive",
      });
    } finally {
      setSavingsGoalSaving(false);
    }
  }

  async function handleAddOrigin(e: React.FormEvent) {
    e.preventDefault();

    if (!newOriginName.trim()) {
      toast({
        title: "Erro",
        description: "Informe o nome da origem",
        variant: "destructive",
      });
      return;
    }

    setOriginSaving(true);

    try {
      const res = await fetch("/api/origins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newOriginName.trim(),
          type: newOriginType,
          creditLimit: newOriginCreditLimit ? parseFloat(newOriginCreditLimit) : null,
          rotativoRateMonth: newOriginRotativo ? parseFloat(newOriginRotativo) : null,
          parcelamentoRate: newOriginParcelamento ? parseFloat(newOriginParcelamento) : null,
          cetAnual: newOriginCet ? parseFloat(newOriginCet) : null,
          billingCycleDay: newOriginBillingDay ? parseInt(newOriginBillingDay) : null,
          dueDateDay: newOriginDueDay ? parseInt(newOriginDueDay) : null,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Erro ao criar origem");
      }

      toast({
        title: "Sucesso",
        description: "Origem adicionada com sucesso",
      });

      setNewOriginName("");
      setNewOriginType("OTHER");
      setNewOriginCreditLimit("");
      setNewOriginRotativo("");
      setNewOriginParcelamento("");
      setNewOriginCet("");
      setNewOriginBillingDay("");
      setNewOriginDueDay("");
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: error instanceof Error ? error.message : "Erro ao adicionar origem",
        variant: "destructive",
      });
    } finally {
      setOriginSaving(false);
    }
  }

  async function handleEditOrigin() {
    if (!editingOrigin || !editOriginName.trim()) return;

    try {
      const res = await fetch(`/api/origins?id=${editingOrigin.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editOriginName.trim(),
          type: editOriginType,
          creditLimit: editOriginCreditLimit ? parseFloat(editOriginCreditLimit) : null,
          rotativoRateMonth: editOriginRotativo ? parseFloat(editOriginRotativo) : null,
          parcelamentoRate: editOriginParcelamento ? parseFloat(editOriginParcelamento) : null,
          cetAnual: editOriginCet ? parseFloat(editOriginCet) : null,
          ...(editOriginType === "CREDIT_CARD" && (correctCycle || cycleChanged) && {
            billingCycleDay: cycle.billingCycleDay,
            dueDateDay: cycle.dueDateDay,
            ...(correctCycle ? { correctCycle: true } : { cycleFrom }),
          }),
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Erro ao atualizar origem");
      }

      toast({
        title: "Sucesso",
        description: "Origem atualizada com sucesso",
      });

      setEditingOrigin(null);
      setEditOriginName("");
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: error instanceof Error ? error.message : "Erro ao atualizar origem",
        variant: "destructive",
      });
    }
  }

  async function handleDeleteOrigin() {
    if (!deletingOrigin) return;

    try {
      const res = await fetch(`/api/origins?id=${deletingOrigin.id}`, {
        method: "DELETE",
      });

      if (!res.ok) throw new Error();

      toast({
        title: "Sucesso",
        description: "Origem excluída com sucesso",
      });

      setDeletingOrigin(null);
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao excluir origem",
        variant: "destructive",
      });
    }
  }

  async function handleLinkTelegram() {
    setTelegramLoading(true);
    try {
      const res = await fetch("/api/telegram/link", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Erro", description: data.error, variant: "destructive" });
        return;
      }
      setTelegramLink(data.deepLink);
      toast({ title: "Link gerado", description: "Clique no link para abrir o Telegram" });
    } catch {
      toast({ title: "Erro", description: "Erro ao gerar link", variant: "destructive" });
    } finally {
      setTelegramLoading(false);
    }
  }

  async function handleUnlinkTelegram() {
    setTelegramLoading(true);
    try {
      await fetch("/api/telegram/link", { method: "DELETE" });
      setTelegramStatus({ linked: false });
      setTelegramLink(null);
      toast({ title: "Sucesso", description: "Telegram desvinculado" });
    } catch {
      toast({ title: "Erro", description: "Erro ao desvincular", variant: "destructive" });
    } finally {
      setTelegramLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  const categoriesWithoutBudget = categories.filter(
    (c) => !budgets.some((b) => b.categoryId === c.id)
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Configurações</h1>
        <p className="text-[13px] leading-[18px] text-muted-foreground">Gerencie orçamentos e regras de categorização</p>
      </div>

      <Tabs defaultValue="budgets">
        <TabsList className="-mx-3 w-auto">
          <TabsTrigger value="budgets">Orçamentos</TabsTrigger>
          <TabsTrigger value="rules">Regras de categorização</TabsTrigger>
          <TabsTrigger value="goals">Meta de economia</TabsTrigger>
          <TabsTrigger value="origins">Origens</TabsTrigger>
          <TabsTrigger value="tags">Tags</TabsTrigger>
          <TabsTrigger value="telegram">Telegram</TabsTrigger>
          <TabsTrigger value="familia">Espaço família</TabsTrigger>
        </TabsList>

        <TabsContent value="budgets" className="space-y-6">
          {/* Add Budget Form */}
          <Section>
            <SectionHeader>
              <SectionTitle>Novo orçamento</SectionTitle>
              <SectionDescription>
                Defina um limite mensal para uma categoria
              </SectionDescription>
            </SectionHeader>
            <SectionContent>
              <form onSubmit={handleSaveBudget} className="flex flex-col sm:flex-row gap-4">
                <div className="flex-1">
                  <Label>Categoria</Label>
                  <Select
                    value={budgetCategoryId}
                    onValueChange={setBudgetCategoryId}
                  >
                    <SelectTrigger className="min-h-[44px]">
                      <SelectValue placeholder="Selecione uma categoria" />
                    </SelectTrigger>
                    <SelectContent>
                      {categoriesWithoutBudget.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          <div className="flex items-center gap-2">
                            <CategoryIcon name={c.name} />
                            {c.name}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-full sm:w-40">
                  <Label>Limite Mensal</Label>
                  <CurrencyInput
                    value={budgetAmount}
                    onChange={setBudgetAmount}
                    className="min-h-[44px]"
                  />
                </div>
                <div className="flex items-end">
                  <Button type="submit" disabled={budgetSaving} className="w-full sm:w-auto min-h-[44px]">
                    <Plus className="mr-2 h-4 w-4" />
                    Adicionar
                  </Button>
                </div>
              </form>
            </SectionContent>
          </Section>

          {/* Budgets List */}
          <Section>
            <SectionHeader>
              <SectionTitle>Orçamentos configurados</SectionTitle>
            </SectionHeader>
            <SectionContent>
              {budgets.length === 0 ? (
                <div className="text-center text-muted-foreground">
                  Nenhum orçamento configurado
                </div>
              ) : (
                <div>
                  {budgets.map((budget) => {
                    const spent = spending[budget.categoryId] || 0;
                    const percentage = Math.min(
                      (spent / budget.amount) * 100,
                      100
                    );
                    const isOver = spent > budget.amount;

                    return (
                      <div
                        key={budget.id}
                        className={`border-t py-3 ${
                          !budget.isActive ? "opacity-50" : ""
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <CategoryIcon name={budget.category.name} />
                            <span className="font-medium truncate">
                              {budget.category.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-4 flex-shrink-0">
                            <div className="text-right">
                              <span
                                className={
                                  isOver ? "text-warning" : "text-muted-foreground"
                                }
                              >
                                {formatCurrency(spent)}
                              </span>
                              <span className="text-muted-foreground"> / </span>
                              <span className="font-medium">
                                {formatCurrency(budget.amount)}
                              </span>
                            </div>
                            <Switch
                              checked={budget.isActive}
                              onCheckedChange={() => handleToggleBudget(budget)}
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              className="min-h-[44px] min-w-[44px]"
                              onClick={() => setDeletingBudgetId(budget.id)}
                            >
                              <Trash2 className="h-4 w-4 text-muted-foreground" />
                            </Button>
                          </div>
                        </div>
                        {budget.isActive && (
                          <div className="mt-3">
                            <Progress value={percentage} />
                            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                              <span>{percentage.toFixed(0)}% utilizado</span>
                              {isOver && (
                                <span className="text-warning">
                                  Excedido em {formatCurrency(spent - budget.amount)}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionContent>
          </Section>
        </TabsContent>

        <TabsContent value="rules" className="space-y-6">
          {/* Add Rule Form */}
          <Section>
            <SectionHeader>
              <SectionTitle>Nova regra</SectionTitle>
              <SectionDescription>
                Crie regras para categorizar transações automaticamente durante a
                importação
              </SectionDescription>
            </SectionHeader>
            <SectionContent>
              <form onSubmit={handleSaveRule} className="flex flex-col sm:flex-row gap-4">
                <div className="flex-1">
                  <Label>Palavra-chave</Label>
                  <Input
                    value={ruleKeyword}
                    onChange={(e) => setRuleKeyword(e.target.value)}
                    placeholder="Ex: UBER, IFOOD, NETFLIX"
                    className="min-h-[44px]"
                  />
                </div>
                <div className="flex-1">
                  <Label>Categoria</Label>
                  <Select
                    value={ruleCategoryId}
                    onValueChange={setRuleCategoryId}
                  >
                    <SelectTrigger className="min-h-[44px]">
                      <SelectValue placeholder="Selecione uma categoria" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          <div className="flex items-center gap-2">
                            <CategoryIcon name={c.name} />
                            {c.name}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end">
                  <Button type="submit" disabled={ruleSaving} className="w-full sm:w-auto min-h-[44px]">
                    <Plus className="mr-2 h-4 w-4" />
                    Adicionar
                  </Button>
                </div>
              </form>
            </SectionContent>
          </Section>

          {/* Rules List */}
          <Section>
            <SectionHeader>
              <SectionTitle>Regras de categorização ({rules.length})</SectionTitle>
            </SectionHeader>
            <SectionContent>
              {rules.length === 0 ? (
                <div className="text-center text-muted-foreground">
                  Nenhuma regra configurada
                </div>
              ) : (
                <div className="grid gap-x-10 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                  {rules.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between border-t py-3"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <code className="rounded bg-muted px-2 py-1 text-sm truncate">
                          {rule.keyword}
                        </code>
                        <span className="text-muted-foreground flex-shrink-0">-&gt;</span>
                        <div className="flex items-center gap-1 min-w-0">
                          <CategoryIcon name={rule.category.name} />
                          <span className="text-sm truncate">{rule.category.name}</span>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="min-h-[44px] min-w-[44px] flex-shrink-0"
                        onClick={() => setDeletingRuleId(rule.id)}
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </SectionContent>
          </Section>
        </TabsContent>

        <TabsContent value="goals" className="space-y-6">
          <Section>
            <SectionHeader>
              <SectionTitle>Meta de economia mensal</SectionTitle>
              <SectionDescription>
                Defina quanto você deseja economizar por mês. O progresso aparece na Visão do mês, em Mais sobre o mês.
              </SectionDescription>
            </SectionHeader>
            <SectionContent>
              <form onSubmit={handleSaveSavingsGoal} className="flex flex-col sm:flex-row gap-4">
                <div className="flex-1">
                  <Label>Meta Mensal (R$)</Label>
                  <CurrencyInput
                    value={savingsGoal}
                    onChange={setSavingsGoal}
                    className="min-h-[44px]"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    A economia é calculada como: Receitas - Despesas
                  </p>
                </div>
                <div className="flex items-end">
                  <Button type="submit" disabled={savingsGoalSaving} className="w-full sm:w-auto min-h-[44px]">
                    {savingsGoalSaving ? "Salvando..." : "Salvar Meta"}
                  </Button>
                </div>
              </form>
            </SectionContent>
          </Section>

          {savingsGoal && parseFloat(savingsGoal) > 0 && (
            <Section>
              <SectionHeader>
                <SectionTitle>Meta atual</SectionTitle>
              </SectionHeader>
              <SectionContent>
                <div className="text-xl font-semibold">
                  {formatCurrency(parseFloat(savingsGoal))}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">por mês</p>
              </SectionContent>
            </Section>
          )}

          {/* Savings History Section (Feature 15) */}
          <Section>
            <SectionHeader>
              <SectionTitle>Histórico de metas</SectionTitle>
              <SectionDescription>
                Acompanhe seu progresso em relação à meta de economia ao longo dos meses
              </SectionDescription>
            </SectionHeader>
            <SectionContent>
              {savingsHistory.length === 0 ? (
                <div className="text-center text-muted-foreground py-8">
                  <History className="mx-auto h-12 w-12 text-muted-foreground mb-2" />
                  <p>Nenhum histórico disponível</p>
                  <p className="text-sm mt-1">
                    Na Visão do mês, volte aos meses anteriores e abra Mais sobre o mês para registrar o histórico
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {savingsHistory.map((record) => {
                    const monthNames = [
                      "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
                      "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
                    ];
                    const monthName = monthNames[record.month - 1];

                    return (
                      <div
                        key={record.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between border-t py-3 gap-3"
                      >
                        <div className="flex items-center gap-3">
                          
                          <div>
                            <div className="font-medium">
                              {monthName} {record.year}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              Meta: {formatCurrency(record.goal)}
                            </div>
                          </div>
                        </div>
                        <div className="text-left sm:text-right">
                          <div className={`text-lg font-semibold `}>
                            {formatCurrency(record.actual)}
                          </div>
                          <div className={`text-sm `}>
                            {record.percentage >= 0 ? record.percentage.toFixed(0) : 0}% da meta
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionContent>
          </Section>
        </TabsContent>

        <TabsContent value="origins" className="space-y-6">
          {/* Add Origin Form */}
          <Section>
            <SectionHeader>
              <SectionTitle>Adicionar origem</SectionTitle>
              <SectionDescription>
                Adicione cartões, bancos ou métodos de pagamento
              </SectionDescription>
            </SectionHeader>
            <SectionContent>
              <form onSubmit={handleAddOrigin} className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="flex-1">
                    <Input
                      value={newOriginName}
                      onChange={(e) => setNewOriginName(e.target.value)}
                      placeholder="Nome da origem"
                      className="min-h-[44px]"
                    />
                  </div>
                  <div className="w-full sm:w-48">
                    <Select value={newOriginType} onValueChange={setNewOriginType}>
                      <SelectTrigger className="min-h-[44px]">
                        <SelectValue placeholder="Tipo" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="CREDIT_CARD">Cartão de Crédito</SelectItem>
                        <SelectItem value="DEBIT">Débito</SelectItem>
                        <SelectItem value="PIX">PIX</SelectItem>
                        <SelectItem value="OTHER">Outro</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {newOriginType === "CREDIT_CARD" && (
                  <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 p-4 bg-muted/50 rounded-lg">
                    <div>
                      <Label className="text-xs text-muted-foreground">Limite (R$)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={newOriginCreditLimit}
                        onChange={(e) => setNewOriginCreditLimit(e.target.value)}
                        placeholder="5000"
                        className="min-h-[36px]"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">Rotativo (%/mês)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={newOriginRotativo}
                        onChange={(e) => setNewOriginRotativo(e.target.value)}
                        placeholder="14.50"
                        className="min-h-[36px]"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">Parcelamento (%)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={newOriginParcelamento}
                        onChange={(e) => setNewOriginParcelamento(e.target.value)}
                        placeholder="4.49"
                        className="min-h-[36px]"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">CET Anual (%)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={newOriginCet}
                        onChange={(e) => setNewOriginCet(e.target.value)}
                        placeholder="84.42"
                        className="min-h-[36px]"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">Dia fechamento</Label>
                      <Input
                        type="number"
                        min="1"
                        max="31"
                        value={newOriginBillingDay}
                        onChange={(e) => setNewOriginBillingDay(e.target.value)}
                        placeholder="15"
                        className="min-h-[36px]"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">Dia vencimento</Label>
                      <Input
                        type="number"
                        min="1"
                        max="31"
                        value={newOriginDueDay}
                        onChange={(e) => setNewOriginDueDay(e.target.value)}
                        placeholder="22"
                        className="min-h-[36px]"
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-end">
                  <Button type="submit" disabled={originSaving} className="w-full sm:w-auto min-h-[44px]">
                    <Plus className="mr-2 h-4 w-4" />
                    Adicionar
                  </Button>
                </div>
              </form>
            </SectionContent>
          </Section>

          {/* Origins List */}
          <Section>
            <SectionHeader>
              <SectionTitle>Suas origens</SectionTitle>
            </SectionHeader>
            <SectionContent>
              {origins.length === 0 ? (
                <div className="text-center text-muted-foreground">
                  Nenhuma origem cadastrada
                </div>
              ) : (
                <div className="grid gap-x-10 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                  {origins.map((origin) => (
                    <div
                      key={origin.id}
                      className="flex items-center justify-between border-t py-3"
                    >
                      {editingOrigin?.id === origin.id ? (
                        <form
                          className="flex min-w-0 flex-col gap-3 flex-1"
                          onSubmit={(event) => {
                            event.preventDefault();
                            handleEditOrigin();
                          }}
                        >
                          <div className="flex flex-col sm:flex-row gap-2">
                            <Input
                              value={editOriginName}
                              onChange={(e) => setEditOriginName(e.target.value)}
                              className="min-h-[36px] flex-1"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                  setEditingOrigin(null);
                                  setEditOriginName("");
                                }
                              }}
                            />
                            <Select value={editOriginType} onValueChange={setEditOriginType}>
                              <SelectTrigger className="min-h-[36px] w-full sm:w-44">
                                <SelectValue placeholder="Tipo" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="CREDIT_CARD">Cartão de Crédito</SelectItem>
                                <SelectItem value="DEBIT">Débito</SelectItem>
                                <SelectItem value="PIX">PIX</SelectItem>
                                <SelectItem value="OTHER">Outro</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          {editOriginType === "CREDIT_CARD" && (
                            <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 p-3 bg-muted/50 rounded-lg">
                              <div>
                                <Label className="text-xs text-muted-foreground">Limite (R$)</Label>
                                <Input type="number" step="0.01" value={editOriginCreditLimit} onChange={(e) => setEditOriginCreditLimit(e.target.value)} placeholder="5000" className="min-h-[32px]" />
                              </div>
                              <div>
                                <Label className="text-xs text-muted-foreground">Rotativo (%/mês)</Label>
                                <Input type="number" step="0.01" value={editOriginRotativo} onChange={(e) => setEditOriginRotativo(e.target.value)} placeholder="14.50" className="min-h-[32px]" />
                              </div>
                              <div>
                                <Label className="text-xs text-muted-foreground">Parcelamento (%)</Label>
                                <Input type="number" step="0.01" value={editOriginParcelamento} onChange={(e) => setEditOriginParcelamento(e.target.value)} placeholder="4.49" className="min-h-[32px]" />
                              </div>
                              <div>
                                <Label className="text-xs text-muted-foreground">CET Anual (%)</Label>
                                <Input type="number" step="0.01" value={editOriginCet} onChange={(e) => setEditOriginCet(e.target.value)} placeholder="84.42" className="min-h-[32px]" />
                              </div>
                              <div>
                                <Label htmlFor="cycle-close" className="text-xs text-muted-foreground">Dia fechamento</Label>
                                <Input id="cycle-close" type="number" min="1" max="31" value={cycle.billingCycleDay ?? ""}
                                  onChange={(e) => setCycleEdits({ ...cycleEdits, billingCycleDay: e.target.value ? Number(e.target.value) : null })}
                                  placeholder="15" className="min-h-[32px]" />
                              </div>
                              <div>
                                <Label htmlFor="cycle-due" className="text-xs text-muted-foreground">Dia vencimento</Label>
                                <Input id="cycle-due" type="number" min="1" max="31" value={cycle.dueDateDay ?? ""}
                                  onChange={(e) => setCycleEdits({ ...cycleEdits, dueDateDay: e.target.value ? Number(e.target.value) : null })}
                                  placeholder="22" className="min-h-[32px]" />
                              </div>
                              <div className="col-span-full space-y-3 border-t pt-2 text-xs">
                                {!correctCycle && (
                                  <div>
                                    <Label htmlFor="cycle-from" className="text-xs text-muted-foreground">A partir do vencimento</Label>
                                    <div className="flex gap-2">
                                      <select id="cycle-from" value={cycleFrom.slice(-2)}
                                        className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-base md:text-sm"
                                        onChange={(e) => setCycleFrom(cycleFrom.split("-")[0] + "-" + e.target.value)}>
                                        {["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto",
                                          "Setembro", "Outubro", "Novembro", "Dezembro"].map((name, i) => (
                                          <option key={name} value={String(i + 1).padStart(2, "0")}>{name}</option>
                                        ))}
                                      </select>
                                      <Input aria-label="Ano do vencimento" className="w-24" type="number"
                                        min="1000" max="9999" required value={cycleFrom.split("-")[0]}
                                        onChange={(e) => setCycleFrom(e.target.value + "-" + cycleFrom.slice(-2))} />
                                    </div>
                                  </div>
                                )}
                                {origin.cycleHistory && (
                                  <div className="space-y-1">
                                    <p className="font-medium">Histórico de regras</p>
                                    <p className="text-muted-foreground">Inicial · {describeCycle(origin.cycleHistory.base)}</p>
                                    {origin.cycleHistory.changes.map((rule) => {
                                      const month = rule.from.split("-").reverse().join("/");
                                      return (
                                        <button type="button" key={rule.from} disabled={correctCycle}
                                          aria-label={`Editar vigência de ${month}`}
                                          onClick={() => selectCycle(rule.from)}
                                          className="flex min-h-8 w-full items-center justify-between gap-1 text-left hover:underline disabled:opacity-60">
                                          {month} · {describeCycle(rule)}
                                          <Pencil className="h-3 w-3 shrink-0" />
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                                <div className="flex items-center justify-between gap-2">
                                  <Label htmlFor="cycle-correction" className="text-xs">Corrigir todo o histórico</Label>
                                  <Switch id="cycle-correction" checked={correctCycle} onCheckedChange={setCorrectCycle} />
                                </div>
                                {correctCycle && (
                                  <p role="alert" className="text-destructive">
                                    Salvar apaga as mudanças de regra e pode alterar os gastos de meses passados.
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              type="submit"
                              className="min-h-[36px]"
                            >
                              Salvar
                            </Button>
                            <Button
                              size="sm"
                              type="button"
                              variant="ghost"
                              onClick={() => {
                                setEditingOrigin(null);
                                setEditOriginName("");
                              }}
                              className="min-h-[36px]"
                            >
                              Cancelar
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <Wallet className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                            <div className="min-w-0">
                              <span className="font-medium truncate block">{origin.name}</span>
                              {origin.type === "CREDIT_CARD" && (
                                <span className="text-xs text-muted-foreground">Cartão de Crédito</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="min-h-[44px] min-w-[44px]"
                              aria-label={`Editar ${origin.name}`}
                              onClick={() => {
                                setEditingOrigin(origin);
                                setEditOriginName(origin.name);
                                setEditOriginType(origin.type || "OTHER");
                                setEditOriginCreditLimit(origin.creditLimit?.toString() || "");
                                setEditOriginRotativo(origin.rotativoRateMonth?.toString() || "");
                                setEditOriginParcelamento(origin.parcelamentoRate?.toString() || "");
                                setEditOriginCet(origin.cetAnual?.toString() || "");
                                setCorrectCycle(false);
                                selectCycle(nextDueMonth(origin));
                              }}
                            >
                              <Pencil className="h-4 w-4 text-muted-foreground" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="min-h-[44px] min-w-[44px]"
                              onClick={() => setDeletingOrigin(origin)}
                            >
                              <Trash2 className="h-4 w-4 text-muted-foreground" />
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </SectionContent>
          </Section>
        </TabsContent>

        <TabsContent value="tags" className="space-y-6">
          {/* Add Tag Form */}
          <Section>
            <SectionHeader>
              <SectionTitle>Nova tag</SectionTitle>
              <SectionDescription>
                Tags são sub-labels dentro de categorias. Use keywords para identificar transações automaticamente.
              </SectionDescription>
            </SectionHeader>
            <SectionContent>
              <form onSubmit={handleSaveTag} className="flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="flex-1">
                    <Label>Nome</Label>
                    <Input
                      value={tagName}
                      onChange={(e) => setTagName(e.target.value)}
                      placeholder="Ex: Combustível, Estacionamento"
                      className="min-h-[44px]"
                    />
                  </div>
                  <div className="flex-1">
                    <Label>Keywords (separadas por vírgula)</Label>
                    <Input
                      value={tagKeywords}
                      onChange={(e) => setTagKeywords(e.target.value)}
                      placeholder="Ex: shell, ipiranga, posto"
                      className="min-h-[44px]"
                    />
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="flex-1">
                    <Label>Categoria</Label>
                    <Select
                      value={tagCategoryId}
                      onValueChange={setTagCategoryId}
                    >
                      <SelectTrigger className="min-h-[44px]">
                        <SelectValue placeholder="Selecione uma categoria" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            <div className="flex items-center gap-2">
                              <CategoryIcon name={c.name} />
                              {c.name}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-end">
                    <Button type="submit" disabled={tagSaving} className="w-full sm:w-auto min-h-[44px]">
                      <Plus className="mr-2 h-4 w-4" />
                      Adicionar
                    </Button>
                  </div>
                </div>
              </form>
            </SectionContent>
          </Section>

          {/* Tags List grouped by category */}
          <Section>
            <SectionHeader>
              <SectionTitle>Tags por categoria ({categoryTags.length})</SectionTitle>
            </SectionHeader>
            <SectionContent>
              {categoryTags.length === 0 ? (
                <div className="text-center text-muted-foreground">
                  Nenhuma tag configurada
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Group tags by category */}
                  {categories
                    .filter(c => categoryTags.some(t => t.categoryId === c.id))
                    .map(category => (
                      <div key={category.id}>
                        <div className="flex items-center gap-2 mb-2">
                          <CategoryIcon name={category.name} />
                          <h4 className="font-medium text-sm">{category.name}</h4>
                        </div>
                        <div className="grid gap-x-10 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ml-5">
                          {categoryTags
                            .filter(t => t.categoryId === category.id)
                            .map(tag => (
                              <div
                                key={tag.id}
                                className="flex items-center justify-between border-t py-3"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="font-medium text-sm">{tag.name}</div>
                                  <div className="text-xs text-muted-foreground truncate">
                                    {tag.keywords}
                                  </div>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="min-h-[44px] min-w-[44px] flex-shrink-0"
                                  onClick={() => setDeletingTagId(tag.id)}
                                >
                                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                                </Button>
                              </div>
                            ))}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </SectionContent>
          </Section>
        </TabsContent>

        <TabsContent value="telegram" className="space-y-4">
          <Section>
            <SectionHeader>
              <SectionTitle>Integração Telegram</SectionTitle>
              <SectionDescription>
                Vincule sua conta para registrar despesas e consultar gastos pelo Telegram.
              </SectionDescription>
            </SectionHeader>
            <SectionContent className="space-y-4">
              {telegramStatus?.linked ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-5 w-5" />
                    <span className="font-medium">Conta vinculada</span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Chat ID: {telegramStatus.chatId}
                  </p>
                  {telegramStatus.linkedAt && (
                    <p className="text-sm text-muted-foreground">
                      Vinculado em: {new Date(telegramStatus.linkedAt).toLocaleDateString("pt-BR")}
                    </p>
                  )}
                  <Button
                    variant="destructive"
                    onClick={handleUnlinkTelegram}
                    disabled={telegramLoading}
                  >
                    {telegramLoading ? "Desvinculando..." : "Desvincular Telegram"}
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <XCircle className="h-5 w-5" />
                    <span>Conta não vinculada</span>
                  </div>
                  {telegramLink ? (
                    <div className="space-y-2">
                      <p className="text-sm">Clique no link abaixo para abrir o Telegram:</p>
                      <a
                        href={telegramLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline break-all"
                      >
                        {telegramLink}
                      </a>
                      <p className="text-xs text-muted-foreground">
                        O link expira em 10 minutos.
                      </p>
                    </div>
                  ) : (
                    <Button
                      onClick={handleLinkTelegram}
                      disabled={telegramLoading}
                      
                    >
                      {telegramLoading ? "Gerando link..." : "Vincular Telegram"}
                    </Button>
                  )}
                </div>
              )}
            </SectionContent>
          </Section>
        </TabsContent>

        <TabsContent value="familia" className="space-y-6">
          <SpaceFamiliaTab />
        </TabsContent>
      </Tabs>

      {/* Delete Budget Confirmation */}
      <AlertDialog
        open={!!deletingBudgetId}
        onOpenChange={() => setDeletingBudgetId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir este orçamento?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteBudget} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Rule Confirmation */}
      <AlertDialog
        open={!!deletingRuleId}
        onOpenChange={() => setDeletingRuleId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir esta regra de categorização?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteRule} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Origin Confirmation */}
      <AlertDialog
        open={!!deletingOrigin}
        onOpenChange={() => setDeletingOrigin(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir a origem &quot;{deletingOrigin?.name}&quot;?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteOrigin} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Tag Confirmation */}
      <AlertDialog open={!!deletingTagId} onOpenChange={() => setDeletingTagId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir tag?</AlertDialogTitle>
            <AlertDialogDescription>
              Transações vinculadas a esta tag perderão a associação.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteTag}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
