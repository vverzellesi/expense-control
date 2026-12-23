"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
  const [editOriginBillingDay, setEditOriginBillingDay] = useState("");
  const [editOriginDueDay, setEditOriginDueDay] = useState("");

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
          billingCycleDay: editOriginBillingDay ? parseInt(editOriginBillingDay) : null,
          dueDateDay: editOriginDueDay ? parseInt(editOriginDueDay) : null,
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
      <div className="flex h-full items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  const categoriesWithoutBudget = categories.filter(
    (c) => !budgets.some((b) => b.categoryId === c.id)
  );

  return (
    <div className="space-y-6 px-4 md:px-6">
      <div>
        <h1 className="page-title">Configurações</h1>
        <p className="text-muted-foreground">Gerencie orçamentos e regras de categorização</p>
      </div>

      <Tabs defaultValue="budgets">
        <TabsList className="w-full flex-wrap h-auto gap-1 sm:w-auto sm:flex-nowrap overflow-x-auto">
          <TabsTrigger value="budgets" className="min-h-[44px] flex-1 sm:flex-initial">
            <Target className="mr-2 h-4 w-4" />
            <span className="hidden sm:inline">Orçamentos</span>
            <span className="sm:hidden">Orçam.</span>
          </TabsTrigger>
          <TabsTrigger value="rules" className="min-h-[44px] flex-1 sm:flex-initial">
            <Tag className="mr-2 h-4 w-4" />
            <span className="hidden sm:inline">Regras de Categorização</span>
            <span className="sm:hidden">Regras</span>
          </TabsTrigger>
          <TabsTrigger value="goals" className="min-h-[44px] flex-1 sm:flex-initial">
            <PiggyBank className="mr-2 h-4 w-4" />
            <span className="hidden sm:inline">Meta de Economia</span>
            <span className="sm:hidden">Metas</span>
          </TabsTrigger>
          <TabsTrigger value="origins" className="min-h-[44px] flex-1 sm:flex-initial">
            <Wallet className="mr-2 h-4 w-4" />
            <span className="hidden sm:inline">Origens</span>
            <span className="sm:hidden">Origens</span>
          </TabsTrigger>
          <TabsTrigger value="tags" className="min-h-[44px] flex-1 sm:flex-initial">
            <Layers className="mr-2 h-4 w-4" />
            <span className="hidden sm:inline">Tags</span>
            <span className="sm:hidden">Tags</span>
          </TabsTrigger>
          <TabsTrigger value="telegram" className="min-h-[44px] flex-1 sm:flex-initial">
            <MessageCircle className="mr-2 h-4 w-4" />
            <span className="hidden sm:inline">Telegram</span>
            <span className="sm:hidden">Telegram</span>
          </TabsTrigger>
          <TabsTrigger value="familia" className="min-h-[44px] flex-1 sm:flex-initial">
            <Users className="mr-2 h-4 w-4" />
            <span className="hidden sm:inline">Espaço Família</span>
            <span className="sm:hidden">Família</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="budgets" className="space-y-6">
          {/* Add Budget Form */}
          <Card>
            <CardHeader>
              <CardTitle>Novo Orçamento</CardTitle>
              <CardDescription>
                Defina um limite mensal para uma categoria
              </CardDescription>
            </CardHeader>
            <CardContent>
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
                            <div
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: c.color }}
                            />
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
            </CardContent>
          </Card>

          {/* Budgets List */}
          <Card>
            <CardHeader>
              <CardTitle>Orçamentos Configurados</CardTitle>
            </CardHeader>
            <CardContent>
              {budgets.length === 0 ? (
                <div className="text-center text-muted-foreground">
                  Nenhum orçamento configurado
                </div>
              ) : (
                <div className="space-y-4">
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
                        className={`rounded-md bg-muted/50 p-4 ${
                          !budget.isActive ? "opacity-50" : ""
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className="h-4 w-4 rounded-full flex-shrink-0"
                              style={{
                                backgroundColor: budget.category.color,
                              }}
                            />
                            <span className="font-medium truncate">
                              {budget.category.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-4 flex-shrink-0">
                            <div className="text-right">
                              <span
                                className={
                                  isOver ? "text-destructive" : "text-muted-foreground"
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
                            <Progress
                              value={percentage}
                              className={`h-2 ${
                                isOver ? "[&>div]:bg-destructive" : ""
                              }`}
                            />
                            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                              <span>{percentage.toFixed(0)}% utilizado</span>
                              {isOver && (
                                <span className="text-destructive">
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
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="rules" className="space-y-6">
          {/* Add Rule Form */}
          <Card>
            <CardHeader>
              <CardTitle>Nova Regra</CardTitle>
              <CardDescription>
                Crie regras para categorizar transações automaticamente durante a
                importação
              </CardDescription>
            </CardHeader>
            <CardContent>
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
                            <div
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: c.color }}
                            />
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
            </CardContent>
          </Card>

          {/* Rules List */}
          <Card>
            <CardHeader>
              <CardTitle>Regras de Categorização ({rules.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {rules.length === 0 ? (
                <div className="text-center text-muted-foreground">
                  Nenhuma regra configurada
                </div>
              ) : (
                <div className="grid gap-2 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                  {rules.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between rounded-md bg-muted/50 p-3"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <code className="rounded bg-muted px-2 py-1 text-sm truncate">
                          {rule.keyword}
                        </code>
                        <span className="text-muted-foreground flex-shrink-0">-&gt;</span>
                        <div className="flex items-center gap-1 min-w-0">
                          <div
                            className="h-3 w-3 rounded-full flex-shrink-0"
                            style={{
                              backgroundColor: rule.category.color,
                            }}
                          />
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
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="goals" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PiggyBank className="h-5 w-5" />
                Meta de Economia Mensal
              </CardTitle>
              <CardDescription>
                Defina quanto você deseja economizar por mês. O progresso será exibido no dashboard.
              </CardDescription>
            </CardHeader>
            <CardContent>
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
            </CardContent>
          </Card>

          {savingsGoal && parseFloat(savingsGoal) > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Meta Atual</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="metric-value text-positive">
                  {formatCurrency(parseFloat(savingsGoal))}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">por mês</p>
              </CardContent>
            </Card>
          )}

          {/* Savings History Section (Feature 15) */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-5 w-5" />
                Histórico de Metas
              </CardTitle>
              <CardDescription>
                Acompanhe seu progresso em relação à meta de economia ao longo dos meses
              </CardDescription>
            </CardHeader>
            <CardContent>
              {savingsHistory.length === 0 ? (
                <div className="text-center text-muted-foreground py-8">
                  <History className="mx-auto h-12 w-12 text-muted-foreground mb-2" />
                  <p>Nenhum histórico disponível</p>
                  <p className="text-sm mt-1">
                    Navegue para meses anteriores no dashboard para registrar o histórico
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {savingsHistory.map((record) => {
                    const monthNames = [
                      "Janeiro", "Fevereiro", "Marco", "Abril", "Maio", "Junho",
                      "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
                    ];
                    const monthName = monthNames[record.month - 1];

                    return (
                      <div
                        key={record.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between rounded-md bg-muted/50 p-4 gap-3"
                      >
                        <div className="flex items-center gap-3">
                          {record.isAchieved ? (
                            <CheckCircle className="h-6 w-6 text-positive flex-shrink-0" />
                          ) : (
                            <XCircle className="h-6 w-6 text-destructive flex-shrink-0" />
                          )}
                          <div>
                            <div className="font-medium">
                              {monthName} {record.year}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              Meta: {formatCurrency(record.goal)}
                            </div>
                          </div>
                        </div>
                        <div className="text-right sm:text-right text-left ml-9 sm:ml-0">
                          <div className={`text-lg font-semibold ${
                            record.actual >= 0 ? "text-positive" : "text-destructive"
                          }`}>
                            {formatCurrency(record.actual)}
                          </div>
                          <div className={`text-sm ${
                            record.isAchieved ? "text-positive" : "text-destructive"
                          }`}>
                            {record.percentage >= 0 ? record.percentage.toFixed(0) : 0}% da meta
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="origins" className="space-y-6">
          {/* Add Origin Form */}
          <Card>
            <CardHeader>
              <CardTitle>Adicionar Origem</CardTitle>
              <CardDescription>
                Adicione cartões, bancos ou métodos de pagamento
              </CardDescription>
            </CardHeader>
            <CardContent>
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
            </CardContent>
          </Card>

          {/* Origins List */}
          <Card>
            <CardHeader>
              <CardTitle>Suas Origens</CardTitle>
            </CardHeader>
            <CardContent>
              {origins.length === 0 ? (
                <div className="text-center text-muted-foreground">
                  Nenhuma origem cadastrada
                </div>
              ) : (
                <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                  {origins.map((origin) => (
                    <div
                      key={origin.id}
                      className="flex items-center justify-between rounded-md bg-muted/50 p-4"
                    >
                      {editingOrigin?.id === origin.id ? (
                        <div className="flex flex-col gap-3 flex-1">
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
                                <Label className="text-xs text-muted-foreground">Dia fechamento</Label>
                                <Input type="number" min="1" max="31" value={editOriginBillingDay} onChange={(e) => setEditOriginBillingDay(e.target.value)} placeholder="15" className="min-h-[32px]" />
                              </div>
                              <div>
                                <Label className="text-xs text-muted-foreground">Dia vencimento</Label>
                                <Input type="number" min="1" max="31" value={editOriginDueDay} onChange={(e) => setEditOriginDueDay(e.target.value)} placeholder="22" className="min-h-[32px]" />
                              </div>
                            </div>
                          )}
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={handleEditOrigin}
                              className="min-h-[36px]"
                            >
                              Salvar
                            </Button>
                            <Button
                              size="sm"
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
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <Wallet className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                            <div className="min-w-0">
                              <span className="font-medium truncate block">{origin.name}</span>
                              {origin.type === "CREDIT_CARD" && (
                                <span className="text-xs text-primary">Cartão de Crédito</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="min-h-[44px] min-w-[44px]"
                              onClick={() => {
                                setEditingOrigin(origin);
                                setEditOriginName(origin.name);
                                setEditOriginType(origin.type || "OTHER");
                                setEditOriginCreditLimit(origin.creditLimit?.toString() || "");
                                setEditOriginRotativo(origin.rotativoRateMonth?.toString() || "");
                                setEditOriginParcelamento(origin.parcelamentoRate?.toString() || "");
                                setEditOriginCet(origin.cetAnual?.toString() || "");
                                setEditOriginBillingDay(origin.billingCycleDay?.toString() || "");
                                setEditOriginDueDay(origin.dueDateDay?.toString() || "");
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
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="tags" className="space-y-6">
          {/* Add Tag Form */}
          <Card>
            <CardHeader>
              <CardTitle>Nova Tag</CardTitle>
              <CardDescription>
                Tags são sub-labels dentro de categorias. Use keywords para identificar transações automaticamente.
              </CardDescription>
            </CardHeader>
            <CardContent>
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
                              <div
                                className="h-3 w-3 rounded-full"
                                style={{ backgroundColor: c.color }}
                              />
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
            </CardContent>
          </Card>

          {/* Tags List grouped by category */}
          <Card>
            <CardHeader>
              <CardTitle>Tags por Categoria ({categoryTags.length})</CardTitle>
            </CardHeader>
            <CardContent>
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
                          <div
                            className="h-3 w-3 rounded-full"
                            style={{ backgroundColor: category.color }}
                          />
                          <h4 className="font-medium text-sm">{category.name}</h4>
                        </div>
                        <div className="grid gap-2 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ml-5">
                          {categoryTags
                            .filter(t => t.categoryId === category.id)
                            .map(tag => (
                              <div
                                key={tag.id}
                                className="flex items-center justify-between rounded-md bg-muted/50 p-3"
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
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="telegram" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageCircle className="h-5 w-5" />
                Integração Telegram
              </CardTitle>
              <CardDescription>
                Vincule sua conta para registrar despesas e consultar gastos pelo Telegram.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {telegramStatus?.linked ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-primary">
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
                        className="text-primary hover:text-primary underline break-all"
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
                      className="bg-primary hover:bg-primary/90"
                    >
                      {telegramLoading ? "Gerando link..." : "Vincular Telegram"}
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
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
