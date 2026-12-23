"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
import { Plus, Pencil, Trash2, RefreshCw, Calendar, Check, Lightbulb, Sparkles, CreditCard } from "lucide-react";
import type { Category, Origin, RecurringExpense, Transaction } from "@/types";

interface RecurringSuggestion {
  description: string;
  normalizedDescription: string;
  avgAmount: number;
  occurrences: number;
  avgDayOfMonth: number;
  categoryId: string | null;
  categoryName: string | null;
  origin: string;
}

interface RecurringExpenseWithTransactions extends RecurringExpense {
  transactions: Transaction[];
}

export default function RecurringPage() {
  const { toast } = useToast();
  const [recurringExpenses, setRecurringExpenses] = useState<RecurringExpenseWithTransactions[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [origins, setOrigins] = useState<Origin[]>([]);
  const [suggestions, setSuggestions] = useState<RecurringSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<RecurringExpense | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [generateAmount, setGenerateAmount] = useState("");
  const [generatingAll, setGeneratingAll] = useState(false);
  const [creatingSuggestion, setCreatingSuggestion] = useState<string | null>(null);

  // Form state
  const [description, setDescription] = useState("");
  const [defaultAmount, setDefaultAmount] = useState("");
  const [dayOfMonth, setDayOfMonth] = useState("1");
  const [type, setType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [origin, setOrigin] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [autoGenerate, setAutoGenerate] = useState(true);
  const [formLoading, setFormLoading] = useState(false);

  const currentDate = new Date();
  const currentMonth = currentDate.getMonth() + 1;
  const currentYear = currentDate.getFullYear();

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (editingExpense) {
      setDescription(editingExpense.description);
      setDefaultAmount(String(editingExpense.defaultAmount));
      setDayOfMonth(String(editingExpense.dayOfMonth));
      setType(editingExpense.type as "INCOME" | "EXPENSE");
      setOrigin(editingExpense.origin);
      setCategoryId(editingExpense.categoryId || "");
      setAutoGenerate(editingExpense.autoGenerate ?? true);
    } else {
      resetForm();
    }
  }, [editingExpense]);

  function resetForm() {
    setDescription("");
    setDefaultAmount("");
    setDayOfMonth("1");
    setType("EXPENSE");
    setOrigin("");
    setCategoryId("");
    setAutoGenerate(true);
  }

  async function fetchData() {
    try {
      setLoading(true);
      const [expensesRes, categoriesRes, originsRes, suggestionsRes] = await Promise.all([
        fetch("/api/recurring"),
        fetch("/api/categories"),
        fetch("/api/origins"),
        fetch("/api/recurring/suggestions"),
      ]);

      const [expensesData, categoriesData, originsData, suggestionsData] = await Promise.all([
        expensesRes.json(),
        categoriesRes.json(),
        originsRes.json(),
        suggestionsRes.json(),
      ]);

      setRecurringExpenses(expensesData);
      setCategories(categoriesData);
      setOrigins(originsData);
      setSuggestions(Array.isArray(suggestionsData) ? suggestionsData : []);
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!description || !defaultAmount || !dayOfMonth || !origin) {
      toast({
        title: "Erro",
        description: "Preencha todos os campos obrigatórios",
        variant: "destructive",
      });
      return;
    }

    setFormLoading(true);

    try {
      const url = editingExpense
        ? `/api/recurring/${editingExpense.id}`
        : "/api/recurring";

      const res = await fetch(url, {
        method: editingExpense ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description,
          defaultAmount: parseFloat(defaultAmount),
          dayOfMonth: parseInt(dayOfMonth),
          type,
          origin,
          categoryId: categoryId || null,
          autoGenerate,
        }),
      });

      if (!res.ok) throw new Error();

      toast({
        title: "Sucesso",
        description: editingExpense
          ? "Despesa recorrente atualizada"
          : "Despesa recorrente criada",
      });

      setIsFormOpen(false);
      setEditingExpense(null);
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao salvar despesa recorrente",
        variant: "destructive",
      });
    } finally {
      setFormLoading(false);
    }
  }

  async function handleDelete() {
    if (!deletingId) return;

    try {
      await fetch(`/api/recurring/${deletingId}`, { method: "DELETE" });

      toast({
        title: "Sucesso",
        description: "Despesa recorrente excluída",
      });

      setDeletingId(null);
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao excluir despesa recorrente",
        variant: "destructive",
      });
    }
  }

  async function handleToggleActive(expense: RecurringExpense) {
    const newIsActive = !expense.isActive;
    setRecurringExpenses((prev) =>
      prev.map((e) =>
        e.id === expense.id ? { ...e, isActive: newIsActive } : e
      )
    );
    try {
      const res = await fetch(`/api/recurring/${expense.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...expense,
          isActive: newIsActive,
        }),
      });
      if (!res.ok) throw new Error();
    } catch (error) {
      setRecurringExpenses((prev) =>
        prev.map((e) =>
          e.id === expense.id ? { ...e, isActive: !newIsActive } : e
        )
      );
      toast({
        title: "Erro",
        description: "Erro ao atualizar status",
        variant: "destructive",
      });
    }
  }

  async function handleGenerate(expense: RecurringExpenseWithTransactions) {
    try {
      const amount = generateAmount ? parseFloat(generateAmount) : undefined;

      const res = await fetch(`/api/recurring/${expense.id}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month: currentMonth,
          year: currentYear,
          amount,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Erro ao gerar transação");
      }

      toast({
        title: "Sucesso",
        description: `Transação de ${formatCurrency(Math.abs(data.amount))} criada para este mês`,
      });

      setGeneratingId(null);
      setGenerateAmount("");

      // Update state locally instead of refetching all data
      setRecurringExpenses((prev) =>
        prev.map((e) =>
          e.id === expense.id
            ? { ...e, transactions: [data, ...e.transactions] }
            : e
        )
      );
    } catch (error) {
      toast({
        title: "Erro",
        description: error instanceof Error ? error.message : "Erro ao gerar transação",
        variant: "destructive",
      });
    }
  }

  async function handleGenerateAll() {
    const pending = recurringExpenses.filter(
      (e) => e.isActive && e.autoGenerate && !hasTransactionThisMonth(e)
    );
    if (pending.length === 0) return;

    setGeneratingAll(true);
    let successCount = 0;
    const newTransactions: Map<string, Transaction> = new Map();

    await Promise.all(
      pending.map(async (expense) => {
        try {
          const res = await fetch(`/api/recurring/${expense.id}/generate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              month: currentMonth,
              year: currentYear,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            newTransactions.set(expense.id, data);
            successCount++;
          }
        } catch {
          // individual failures are silently skipped
        }
      })
    );

    if (successCount > 0) {
      setRecurringExpenses((prev) =>
        prev.map((e) => {
          const newTx = newTransactions.get(e.id);
          return newTx ? { ...e, transactions: [newTx, ...e.transactions] } : e;
        })
      );
    }

    toast({
      title: successCount === pending.length ? "Sucesso" : "Parcialmente gerado",
      description:
        successCount === pending.length
          ? `${successCount} transação(ões) gerada(s)`
          : `${successCount} de ${pending.length} transações geradas`,
      variant: successCount === 0 ? "destructive" : "default",
    });

    setGeneratingAll(false);
  }

  function hasTransactionThisMonth(expense: RecurringExpenseWithTransactions): boolean {
    return expense.transactions.some((t) => {
      const date = new Date(t.date);
      return date.getMonth() + 1 === currentMonth && date.getFullYear() === currentYear;
    });
  }

  function getLastTransactionAmount(expense: RecurringExpenseWithTransactions): number | null {
    if (expense.transactions.length === 0) return null;
    return Math.abs(expense.transactions[0].amount);
  }

  async function createFromSuggestion(suggestion: RecurringSuggestion) {
    setCreatingSuggestion(suggestion.normalizedDescription);

    try {
      const res = await fetch("/api/recurring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: suggestion.description,
          defaultAmount: suggestion.avgAmount,
          dayOfMonth: suggestion.avgDayOfMonth,
          type: "EXPENSE",
          origin: suggestion.origin,
          categoryId: suggestion.categoryId,
        }),
      });

      if (!res.ok) throw new Error();

      toast({
        title: "Sucesso",
        description: "Despesa recorrente criada a partir da sugestão",
      });

      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao criar despesa recorrente",
        variant: "destructive",
      });
    } finally {
      setCreatingSuggestion(null);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  function getGeneratedThisMonth(typeFilter: "EXPENSE" | "INCOME") {
    return recurringExpenses
      .filter((e) => e.isActive && e.type === typeFilter && hasTransactionThisMonth(e))
      .reduce((sum, e) => {
        const monthTx = e.transactions.find((t) => {
          const date = new Date(t.date);
          return date.getMonth() + 1 === currentMonth && date.getFullYear() === currentYear;
        });
        return sum + (monthTx ? Math.abs(monthTx.amount) : 0);
      }, 0);
  }
  const generatedExpenseThisMonth = getGeneratedThisMonth("EXPENSE");
  const generatedIncomeThisMonth = getGeneratedThisMonth("INCOME");
  const totalActiveExpenseAmount = recurringExpenses
    .filter((e) => e.isActive && e.type === "EXPENSE")
    .reduce((sum, e) => sum + e.defaultAmount, 0);
  const totalActiveIncomeAmount = recurringExpenses
    .filter((e) => e.isActive && e.type === "INCOME")
    .reduce((sum, e) => sum + e.defaultAmount, 0);
  const hasIncomeRecurrences = totalActiveIncomeAmount > 0 || generatedIncomeThisMonth > 0;

  const monthName = currentDate.toLocaleDateString("pt-BR", { month: "long" });

  return (
    <div className="space-y-6 px-4 md:px-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Despesas Recorrentes</h1>
          <p className="text-muted-foreground">
            Gerencie suas despesas fixas mensais com valores variáveis
          </p>
        </div>
        <Dialog
          open={isFormOpen}
          onOpenChange={(open) => {
            setIsFormOpen(open);
            if (!open) setEditingExpense(null);
          }}
        >
          <DialogTrigger asChild>
            <Button className="w-full sm:w-auto min-h-[44px]">
              <Plus className="mr-2 h-4 w-4" />
              Nova Recorrente
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editingExpense ? "Editar Despesa Recorrente" : "Nova Despesa Recorrente"}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div
                  className={`cursor-pointer rounded-lg border-2 p-3 text-center transition-colors ${
                    type === "EXPENSE"
                      ? "border-foreground bg-muted text-foreground"
                      : "border-border hover:border-foreground/30"
                  }`}
                  onClick={() => setType("EXPENSE")}
                >
                  Despesa
                </div>
                <div
                  className={`cursor-pointer rounded-lg border-2 p-3 text-center transition-colors ${
                    type === "INCOME"
                      ? "border-positive bg-positive-soft text-positive"
                      : "border-border hover:border-foreground/30"
                  }`}
                  onClick={() => setType("INCOME")}
                >
                  Receita
                </div>
              </div>

              <div>
                <Label>Descrição *</Label>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Internet, Aluguel, Streaming"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Valor Padrão *</Label>
                  <CurrencyInput
                    value={defaultAmount}
                    onChange={setDefaultAmount}
                  />
                </div>
                <div>
                  <Label>Dia do Mês *</Label>
                  <Input
                    type="number"
                    min="1"
                    max="31"
                    value={dayOfMonth}
                    onChange={(e) => setDayOfMonth(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label>Origem *</Label>
                <Select value={origin} onValueChange={setOrigin}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {origins.map((o) => (
                      <SelectItem key={o.id} value={o.name}>
                        {o.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>Categoria</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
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

              <div className="flex items-center justify-between rounded-md bg-muted/50 p-3">
                <div>
                  <Label className="text-base">Gerar automaticamente</Label>
                  <p className="text-sm text-muted-foreground">
                    Desative para despesas que vem na fatura do cartão
                  </p>
                </div>
                <Switch
                  checked={autoGenerate}
                  onCheckedChange={setAutoGenerate}
                />
              </div>

              <div className="flex gap-2 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsFormOpen(false);
                    setEditingExpense(null);
                  }}
                  className="flex-1"
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={formLoading} className="flex-1">
                  {formLoading ? "Salvando..." : editingExpense ? "Atualizar" : "Criar"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Generate for current month */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            <span className="capitalize">{monthName} {currentYear}</span>
          </CardTitle>
          {(() => {
            const pendingCount = recurringExpenses.filter(
              (e) => e.isActive && e.autoGenerate && !hasTransactionThisMonth(e)
            ).length;
            return (
              <Button
                size="sm"
                className="min-h-[44px]"
                disabled={pendingCount === 0 || generatingAll}
                onClick={handleGenerateAll}
              >
                <RefreshCw className={`mr-2 h-4 w-4 ${generatingAll ? "animate-spin" : ""}`} />
                {generatingAll ? "Gerando..." : `Gerar Todas (${pendingCount})`}
              </Button>
            );
          })()}
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground">{hasIncomeRecurrences ? "Despesas geradas:" : "Gerado neste mês:"}</span>
              <span className="font-semibold text-foreground">{formatCurrency(generatedExpenseThisMonth)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground">{hasIncomeRecurrences ? "Despesas previstas:" : "Previsto:"}</span>
              <span className="font-semibold">{formatCurrency(totalActiveExpenseAmount)}</span>
            </div>
            {hasIncomeRecurrences && (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">Receitas geradas:</span>
                  <span className="font-semibold text-positive">{formatCurrency(generatedIncomeThisMonth)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">Receitas previstas:</span>
                  <span className="font-semibold">{formatCurrency(totalActiveIncomeAmount)}</span>
                </div>
              </>
            )}
          </div>
          <div className="space-y-2">
            {recurringExpenses.filter(e => e.isActive).map((expense) => {
              const hasThisMonth = hasTransactionThisMonth(expense);
              const lastAmount = getLastTransactionAmount(expense);

              return (
                <div
                  key={expense.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between rounded-md bg-muted/50 p-3 gap-3"
                >
                  <div className="flex items-center gap-3">
                    {expense.category && (
                      <div
                        className="h-4 w-4 rounded-full flex-shrink-0"
                        style={{ backgroundColor: expense.category.color }}
                      />
                    )}
                    <div className="min-w-0">
                      <span className="font-medium block truncate">{expense.description}</span>
                      <div className="text-sm text-muted-foreground">
                        Padrão: {formatCurrency(expense.defaultAmount)}
                        {lastAmount && lastAmount !== expense.defaultAmount && (
                          <span className="ml-2">
                            (último: {formatCurrency(lastAmount)})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {hasThisMonth ? (
                      <Badge variant="positive" className="min-h-[44px] px-3">
                        <Check className="mr-1 h-3 w-3" />
                        {expense.autoGenerate ? "Gerado" : "Vinculado"}
                      </Badge>
                    ) : !expense.autoGenerate ? (
                      <Badge variant="outline" className="text-muted-foreground min-h-[44px] px-3">
                        <CreditCard className="mr-1 h-3 w-3" />
                        Aguardando fatura
                      </Badge>
                    ) : generatingId === expense.id ? (
                      <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                        <CurrencyInput
                          placeholder={`R$ ${expense.defaultAmount.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`}
                          value={generateAmount}
                          onChange={setGenerateAmount}
                          className="w-full sm:w-36 min-h-[44px]"
                        />
                        <Button size="sm" className="min-h-[44px]" onClick={() => handleGenerate(expense)}>
                          OK
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-[44px]"
                          onClick={() => {
                            setGeneratingId(null);
                            setGenerateAmount("");
                          }}
                        >
                          X
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-[44px]"
                        onClick={() => setGeneratingId(expense.id)}
                      >
                        <RefreshCw className="mr-1 h-3 w-3" />
                        Gerar
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* All recurring expenses */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle>Todas as Despesas Recorrentes ({recurringExpenses.length})</CardTitle>
            {recurringExpenses.length > 0 && (
              <div className="text-sm font-medium text-muted-foreground">
                Total: <span className="text-foreground">{formatCurrency(
                  recurringExpenses
                    .filter((e) => e.isActive && e.type === "EXPENSE")
                    .reduce((sum, e) => sum + e.defaultAmount, 0)
                )}</span>
                {recurringExpenses.some((e) => e.isActive && e.type === "INCOME") && (
                  <span className="ml-3">
                    Receita: <span className="text-positive">{formatCurrency(
                      recurringExpenses
                        .filter((e) => e.isActive && e.type === "INCOME")
                        .reduce((sum, e) => sum + e.defaultAmount, 0)
                    )}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {recurringExpenses.length === 0 ? (
            <div className="text-center text-muted-foreground">
              Nenhuma despesa recorrente cadastrada
            </div>
          ) : (
            <div className="space-y-3">
              {recurringExpenses.map((expense) => (
                <div
                  key={expense.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between rounded-md bg-muted/50 p-4 gap-4 ${
                    !expense.isActive ? "opacity-50" : ""
                  }`}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    {expense.category && (
                      <div
                        className="h-5 w-5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: expense.category.color }}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="font-medium truncate">{expense.description}</div>
                      <div className="text-sm text-muted-foreground">
                        Dia {expense.dayOfMonth} - {expense.origin}
                        {expense.category && ` - ${expense.category.name}`}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 flex-wrap sm:flex-nowrap justify-end">
                    {!expense.autoGenerate && (
                      <Badge variant="outline" className="text-xs">
                        <CreditCard className="mr-1 h-3 w-3" />
                        Via fatura
                      </Badge>
                    )}
                    <div className="text-right">
                      <div
                        className={`font-semibold ${
                          expense.type === "INCOME" ? "text-foreground" : "text-foreground"
                        }`}
                      >
                        {expense.type === "INCOME" ? "+" : "-"}
                        {formatCurrency(expense.defaultAmount)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {expense.transactions.length} lançamento(s)
                      </div>
                    </div>

                    <Switch
                      checked={expense.isActive}
                      onCheckedChange={() => handleToggleActive(expense)}
                    />

                    <Button
                      variant="ghost"
                      size="icon"
                      className="min-h-[44px] min-w-[44px]"
                      onClick={() => {
                        setEditingExpense(expense);
                        setIsFormOpen(true);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      className="min-h-[44px] min-w-[44px]"
                      onClick={() => setDeletingId(expense.id)}
                    >
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Suggestions Section */}
      {suggestions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lightbulb className="h-5 w-5 text-muted-foreground" />
              Sugestões de Despesas Recorrentes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-sm text-muted-foreground">
              Detectamos padrões de gastos que podem ser recorrentes. Clique para adicionar.
            </p>
            <div className="space-y-2">
              {suggestions.map((suggestion) => (
                <div
                  key={suggestion.normalizedDescription}
                  className="rounded-md bg-muted/50 p-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{suggestion.description}</div>
                      <div className="text-sm text-muted-foreground">
                        {suggestion.occurrences}x nos últimos 6 meses - Dia ~{suggestion.avgDayOfMonth}
                      </div>
                      <div className="text-sm text-muted-foreground truncate">
                        {suggestion.origin}
                        {suggestion.categoryName && ` - ${suggestion.categoryName}`}
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 flex-shrink-0">
                      <div className="text-left sm:text-right">
                        <div className="font-semibold text-foreground">
                          ~{formatCurrency(suggestion.avgAmount)}
                        </div>
                        <div className="text-xs text-muted-foreground">média</div>
                      </div>
                      <Button
                        size="sm"
                        className="min-h-[44px]"
                        onClick={() => createFromSuggestion(suggestion)}
                        disabled={creatingSuggestion === suggestion.normalizedDescription}
                      >
                        <Sparkles className="mr-1 h-4 w-4" />
                        <span className="hidden sm:inline">
                          {creatingSuggestion === suggestion.normalizedDescription
                            ? "Criando..."
                            : "Adicionar"}
                        </span>
                        <span className="sm:hidden">
                          {creatingSuggestion === suggestion.normalizedDescription
                            ? "..."
                            : "+"}
                        </span>
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Delete Confirmation */}
      <AlertDialog open={!!deletingId} onOpenChange={() => setDeletingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir esta despesa recorrente? As transações
              já geradas serão mantidas, mas não estarão mais vinculadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
