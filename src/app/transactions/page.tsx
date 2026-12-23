"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { TransactionForm } from "@/components/TransactionForm";
import { DateRangePicker } from "@/components/DateRangePicker";
import { formatCurrency, formatDate, toLocalDateString } from "@/lib/utils";
import { Plus, Pencil, Trash2, Filter, Search, X, Tag, Repeat, DollarSign } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { FilterDrawer, UNCATEGORIZED_FILTER } from "@/components/FilterDrawer";
import type { Transaction, Category, Origin } from "@/types";

function TransactionsContent() {
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [origins, setOrigins] = useState<Origin[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(searchParams.get("new") === "true");
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [makingRecurring, setMakingRecurring] = useState<Transaction | null>(null);
  const [recurringLoading, setRecurringLoading] = useState(false);

  // Filters
  const currentDate = new Date();
  const currentMonthStart = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
  const currentMonthEnd = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0);
  const [filterStartDate, setFilterStartDate] = useState(toLocalDateString(currentMonthStart));
  const [filterEndDate, setFilterEndDate] = useState(toLocalDateString(currentMonthEnd));
  const [filterCategory, setFilterCategory] = useState<string>(searchParams.get("categoryId") || "all");
  const [filterType, setFilterType] = useState<string>("all");
  const [filterFixed, setFilterFixed] = useState(false);
  const [filterInstallment, setFilterInstallment] = useState(false);
  const [filterOrigin, setFilterOrigin] = useState<string>(searchParams.get("origin") || "all");
  const [showFilterDrawer, setShowFilterDrawer] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [filterTag, setFilterTag] = useState("");
  const [allTags, setAllTags] = useState<string[]>([]);
  const [filterMinAmount, setFilterMinAmount] = useState("");
  const [filterMaxAmount, setFilterMaxAmount] = useState("");
  const [minAmountInput, setMinAmountInput] = useState("");
  const [maxAmountInput, setMaxAmountInput] = useState("");

  useEffect(() => {
    fetchData();
  }, [filterStartDate, filterEndDate, filterCategory, filterType, filterFixed, filterInstallment, filterOrigin, searchQuery, filterTag, filterMinAmount, filterMaxAmount]);

  // Sync filters with URL searchParams (handles back/forward, client-side navigation from dashboard)
  useEffect(() => {
    const categoryId = searchParams.get("categoryId");
    const type = searchParams.get("type");
    const isFixed = searchParams.get("isFixed");
    const isInstallment = searchParams.get("isInstallment");
    const origin = searchParams.get("origin");
    const month = searchParams.get("month");
    const year = searchParams.get("year");

    setFilterCategory(categoryId || "all");
    setFilterType(type || "all");
    setFilterFixed(isFixed === "true");
    setFilterInstallment(isInstallment === "true");
    setFilterOrigin(origin || "all");

    // Convert month/year to date range, or reset to current month
    if (month && year) {
      const m = parseInt(month, 10);
      const y = parseInt(year, 10);
      if (!isNaN(m) && !isNaN(y)) {
        const start = new Date(y, m - 1, 1);
        const end = new Date(y, m, 0);
        setFilterStartDate(toLocalDateString(start));
        setFilterEndDate(toLocalDateString(end));
      }
    } else {
      setFilterStartDate(toLocalDateString(currentMonthStart));
      setFilterEndDate(toLocalDateString(currentMonthEnd));
    }

    if (categoryId || type || isFixed || isInstallment || origin) {
      setShowFilterDrawer(true);
    }
  }, [searchParams]);

  useEffect(() => {
    fetchCategories();
    fetchOrigins();
  }, []);

  async function fetchData() {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (filterStartDate) params.set("startDate", filterStartDate);
      if (filterEndDate) params.set("endDate", filterEndDate);
      if (filterCategory && filterCategory !== "all") params.set("categoryId", filterCategory);
      if (filterType && filterType !== "all") params.set("type", filterType);
      if (filterFixed) params.set("isFixed", "true");
      if (filterInstallment) params.set("isInstallment", "true");
      if (filterOrigin && filterOrigin !== "all") params.set("origin", filterOrigin);
      if (searchQuery) params.set("search", searchQuery);
      if (filterTag) params.set("tag", filterTag);
      if (filterMinAmount) params.set("minAmount", filterMinAmount);
      if (filterMaxAmount) params.set("maxAmount", filterMaxAmount);

      const res = await fetch(`/api/transactions?${params.toString()}`);
      const data = await res.json();
      setTransactions(data);

      // Extract unique tags from all transactions
      const tagsSet = new Set<string>();
      data.forEach((t: Transaction) => {
        if (t.tags) {
          try {
            const parsedTags = JSON.parse(t.tags);
            parsedTags.forEach((tag: string) => tagsSet.add(tag));
          } catch {
            // Ignore parsing errors
          }
        }
      });
      setAllTags(Array.from(tagsSet).sort());
    } catch (error) {
      console.error("Error fetching transactions:", error);
    } finally {
      setLoading(false);
    }
  }

  async function fetchCategories() {
    const res = await fetch("/api/categories");
    const data = await res.json();
    setCategories(data);
  }

  async function fetchOrigins() {
    const res = await fetch("/api/origins");
    const data = await res.json();
    setOrigins(data);
  }

  async function handleDelete() {
    if (!deletingId) return;

    try {
      await fetch(`/api/transactions/${deletingId}`, {
        method: "DELETE",
      });
      setDeletingId(null);
      fetchData();
    } catch (error) {
      console.error("Error deleting transaction:", error);
    }
  }

  function handleFormSuccess() {
    setIsFormOpen(false);
    setEditingTransaction(null);
    fetchData();
  }

  async function handleMakeRecurring() {
    if (!makingRecurring) return;

    try {
      setRecurringLoading(true);
      const transactionDate = new Date(makingRecurring.date);
      const dayOfMonth = transactionDate.getDate();

      const res = await fetch(`/api/transactions/${makingRecurring.id}/make-recurring`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dayOfMonth, autoGenerate: true }),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Erro ao criar despesa recorrente");
      }

      toast({
        title: "Sucesso",
        description: "Despesa recorrente criada com sucesso",
      });

      setMakingRecurring(null);
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: error instanceof Error ? error.message : "Erro ao criar despesa recorrente",
        variant: "destructive",
      });
    } finally {
      setRecurringLoading(false);
    }
  }

  function handleDateRangeChange(startDate: string, endDate: string) {
    setFilterStartDate(startDate);
    setFilterEndDate(endDate);
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setSearchQuery(searchInput);
  }

  function clearSearch() {
    setSearchInput("");
    setSearchQuery("");
  }

  // Count active filters for badge (excludes date range since it always has a value)
  function getActiveFilterCount() {
    let count = 0;
    if (filterCategory && filterCategory !== "all") count++;
    if (filterType && filterType !== "all") count++;
    if (filterOrigin && filterOrigin !== "all") count++;
    if (filterFixed) count++;
    if (filterInstallment) count++;
    if (filterTag) count++;
    if (filterMinAmount) count++;
    if (filterMaxAmount) count++;
    return count;
  }

  // Handle mobile filter drawer apply
  function handleFilterDrawerApply(filters: {
    startDate: string;
    endDate: string;
    category: string;
    type: string;
    origin: string;
    isFixed: boolean;
    isInstallment: boolean;
    tag: string;
    minAmount: string;
    maxAmount: string;
  }) {
    setFilterStartDate(filters.startDate);
    setFilterEndDate(filters.endDate);
    setFilterCategory(filters.category);
    setFilterType(filters.type);
    setFilterOrigin(filters.origin);
    setFilterFixed(filters.isFixed);
    setFilterInstallment(filters.isInstallment);
    setFilterTag(filters.tag);
    setFilterMinAmount(filters.minAmount);
    setFilterMaxAmount(filters.maxAmount);
    setMinAmountInput(filters.minAmount);
    setMaxAmountInput(filters.maxAmount);
  }

  function clearAllFilters() {
    setFilterStartDate(toLocalDateString(currentMonthStart));
    setFilterEndDate(toLocalDateString(currentMonthEnd));
    setFilterCategory("all");
    setFilterType("all");
    setFilterOrigin("all");
    setFilterFixed(false);
    setFilterInstallment(false);
    setFilterTag("");
    setFilterMinAmount("");
    setFilterMaxAmount("");
    setMinAmountInput("");
    setMaxAmountInput("");
  }

  function handleAmountBlur(field: "min" | "max") {
    if (field === "min") {
      setFilterMinAmount(minAmountInput);
    } else {
      setFilterMaxAmount(maxAmountInput);
    }
  }

  function handleAmountKeyDown(e: React.KeyboardEvent, field: "min" | "max") {
    if (e.key === "Enter") {
      handleAmountBlur(field);
    }
  }

  const activeFilterCount = getActiveFilterCount();

  // Group transactions by date range
  function groupTransactionsByDateRange(txs: Transaction[]) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const weekStart = new Date(today);
    weekStart.setDate(weekStart.getDate() - today.getDay());
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);

    const groups: { label: string; transactions: Transaction[] }[] = [
      { label: "Hoje", transactions: [] },
      { label: "Ontem", transactions: [] },
      { label: "Esta semana", transactions: [] },
      { label: "Este mês", transactions: [] },
      { label: "Mês passado", transactions: [] },
      { label: "Anteriores", transactions: [] },
    ];

    txs.forEach((t) => {
      const date = new Date(t.date);
      const txDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());

      if (txDate.getTime() === today.getTime()) {
        groups[0].transactions.push(t);
      } else if (txDate.getTime() === yesterday.getTime()) {
        groups[1].transactions.push(t);
      } else if (txDate >= weekStart && txDate < yesterday) {
        groups[2].transactions.push(t);
      } else if (txDate >= monthStart && txDate < weekStart) {
        groups[3].transactions.push(t);
      } else if (txDate >= lastMonthStart && txDate <= lastMonthEnd) {
        groups[4].transactions.push(t);
      } else {
        groups[5].transactions.push(t);
      }
    });

    return groups.filter((g) => g.transactions.length > 0);
  }

  const groupedTransactions = groupTransactionsByDateRange(transactions);

  const totalIncome = transactions
    .filter((t) => t.type === "INCOME")
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);
  const totalExpense = transactions
    .filter((t) => t.type === "EXPENSE")
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);
  const balance = totalIncome - totalExpense;

  const typeButtons = [
    { value: "all", label: "Todos", activeClass: "bg-primary text-primary-foreground" },
    { value: "EXPENSE", label: "Despesa", activeClass: "bg-foreground text-background" },
    { value: "INCOME", label: "Receita", activeClass: "bg-positive text-positive-foreground" },
    { value: "TRANSFER", label: "Transferência", activeClass: "bg-info text-info-foreground" },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="page-title">Transações</h1>
        <div className="flex flex-col sm:flex-row gap-2">
          <form onSubmit={handleSearch} className="relative flex">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por descrição..."
                className="w-full md:w-64 pl-9 pr-8"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </form>
          <div className="flex gap-2">
            {/* Mobile filter button with badge */}
            <Button
              variant="outline"
              onClick={() => setShowFilterDrawer(true)}
              className="md:hidden relative"
            >
              <Filter className="mr-2 h-4 w-4" />
              Filtros
              {activeFilterCount > 0 && (
                <span className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
                  {activeFilterCount}
                </span>
              )}
            </Button>
            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  <span className="hidden sm:inline">Nova Transação</span>
                  <span className="sm:hidden">Nova</span>
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>
                    {editingTransaction ? "Editar Transação" : "Nova Transação"}
                  </DialogTitle>
                </DialogHeader>
                <TransactionForm
                  categories={categories}
                  origins={origins}
                  transaction={editingTransaction}
                  onSuccess={handleFormSuccess}
                  onCancel={() => {
                    setIsFormOpen(false);
                    setEditingTransaction(null);
                  }}
                />
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      {/* Desktop Filters - Always visible */}
      <div className="hidden rounded-lg bg-card p-4 shadow-sm md:block">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          {/* Date Range */}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Período</span>
            <DateRangePicker
              startDate={filterStartDate}
              endDate={filterEndDate}
              onRangeChange={handleDateRangeChange}
            />
          </div>

          {/* Type - Button Group */}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Tipo</span>
            <div className="inline-flex h-10 overflow-hidden rounded-md border border-input bg-card">
              {typeButtons.map((btn) => (
                <button
                  key={btn.value}
                  type="button"
                  className={`px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring border-r last:border-r-0 ${
                    filterType === btn.value
                      ? btn.activeClass
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                  onClick={() => setFilterType(btn.value)}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category */}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Categoria</span>
            <Select value={filterCategory} onValueChange={setFilterCategory}>
              <SelectTrigger className={`w-[180px] bg-card ${filterCategory !== "all" ? "border-primary/30 ring-1 ring-primary/20" : ""}`}>
                <SelectValue placeholder="Todas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as categorias</SelectItem>
                <SelectItem value={UNCATEGORIZED_FILTER}>
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-3 flex-shrink-0 rounded-full border border-dashed border-muted-foreground" />
                    Sem categoria
                  </div>
                </SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    <div className="flex items-center gap-2">
                      <div
                        className="h-3 w-3 rounded-full flex-shrink-0"
                        style={{ backgroundColor: c.color }}
                      />
                      {c.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Origin */}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Origem</span>
            <Select value={filterOrigin} onValueChange={setFilterOrigin}>
              <SelectTrigger className={`w-[160px] bg-card ${filterOrigin !== "all" ? "border-primary/30 ring-1 ring-primary/20" : ""}`}>
                <SelectValue placeholder="Todas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as origens</SelectItem>
                {origins.map((o) => (
                  <SelectItem key={o.id} value={o.name}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Amount Range */}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Valor (R$)</span>
            <div className="flex items-center gap-1">
              <Input
                type="number"
                placeholder="Mín"
                value={minAmountInput}
                onChange={(e) => setMinAmountInput(e.target.value)}
                onBlur={() => handleAmountBlur("min")}
                onKeyDown={(e) => handleAmountKeyDown(e, "min")}
                className={`w-24 h-10 bg-card ${filterMinAmount ? "border-primary/30 ring-1 ring-primary/20" : ""}`}
                min="0"
                step="0.01"
              />
              <span className="text-muted-foreground text-sm">-</span>
              <Input
                type="number"
                placeholder="Máx"
                value={maxAmountInput}
                onChange={(e) => setMaxAmountInput(e.target.value)}
                onBlur={() => handleAmountBlur("max")}
                onKeyDown={(e) => handleAmountKeyDown(e, "max")}
                className={`w-24 h-10 bg-card ${filterMaxAmount ? "border-primary/30 ring-1 ring-primary/20" : ""}`}
                min="0"
                step="0.01"
              />
            </div>
          </div>

          {/* Switches */}
          <div className="flex items-center gap-4 pb-1">
            <div className="flex items-center gap-2">
              <Switch
                id="fixed"
                checked={filterFixed}
                onCheckedChange={setFilterFixed}
              />
              <Label htmlFor="fixed" className="text-sm cursor-pointer">Fixas</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="installment"
                checked={filterInstallment}
                onCheckedChange={setFilterInstallment}
              />
              <Label htmlFor="installment" className="text-sm cursor-pointer">Parceladas</Label>
            </div>
          </div>

          {/* Tags */}
          {allTags.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">Tag</span>
              <Select value={filterTag || "__all__"} onValueChange={(v) => setFilterTag(v === "__all__" ? "" : v)}>
                <SelectTrigger className={`w-[140px] bg-card ${filterTag ? "border-primary/30 ring-1 ring-primary/20" : ""}`}>
                  <SelectValue placeholder="Todas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todas</SelectItem>
                  {allTags.map((tag) => (
                    <SelectItem key={tag} value={tag}>
                      <div className="flex items-center gap-1">
                        <Tag className="h-3 w-3" />
                        {tag}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Clear Filters */}
          {activeFilterCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearAllFilters}
              className="text-muted-foreground hover:text-foreground pb-1"
            >
              <X className="mr-1 h-3 w-3" />
              Limpar filtros ({activeFilterCount})
            </Button>
          )}
        </div>
      </div>

      {/* Active Filter Badges (visible on both mobile and desktop) */}
      {activeFilterCount > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {filterCategory !== "all" && (
            <Badge
              variant="secondary"
              className="cursor-pointer gap-1 pr-1"
              onClick={() => setFilterCategory("all")}
            >
              {filterCategory === UNCATEGORIZED_FILTER
                ? "Sem categoria"
                : categories.find((c) => c.id === filterCategory)?.name || "Categoria"}
              <X className="h-3 w-3 hover:text-foreground" />
            </Badge>
          )}
          {filterType !== "all" && (
            <Badge
              variant="secondary"
              className="cursor-pointer gap-1 pr-1"
              onClick={() => setFilterType("all")}
            >
              {typeButtons.find((b) => b.value === filterType)?.label}
              <X className="h-3 w-3 hover:text-foreground" />
            </Badge>
          )}
          {filterOrigin !== "all" && (
            <Badge
              variant="secondary"
              className="cursor-pointer gap-1 pr-1"
              onClick={() => setFilterOrigin("all")}
            >
              {filterOrigin}
              <X className="h-3 w-3 hover:text-foreground" />
            </Badge>
          )}
          {filterFixed && (
            <Badge
              variant="secondary"
              className="cursor-pointer gap-1 pr-1"
              onClick={() => setFilterFixed(false)}
            >
              Fixas
              <X className="h-3 w-3 hover:text-foreground" />
            </Badge>
          )}
          {filterInstallment && (
            <Badge
              variant="secondary"
              className="cursor-pointer gap-1 pr-1"
              onClick={() => setFilterInstallment(false)}
            >
              Parceladas
              <X className="h-3 w-3 hover:text-foreground" />
            </Badge>
          )}
          {filterTag && (
            <Badge
              variant="secondary"
              className="cursor-pointer gap-1 pr-1"
              onClick={() => setFilterTag("")}
            >
              <Tag className="h-3 w-3" />
              {filterTag}
              <X className="h-3 w-3 hover:text-foreground" />
            </Badge>
          )}
          {(filterMinAmount || filterMaxAmount) && (
            <Badge
              variant="secondary"
              className="cursor-pointer gap-1 pr-1"
              onClick={() => {
                setFilterMinAmount("");
                setFilterMaxAmount("");
                setMinAmountInput("");
                setMaxAmountInput("");
              }}
            >
              <DollarSign className="h-3 w-3" />
              {filterMinAmount && filterMaxAmount
                ? `R$ ${filterMinAmount} - R$ ${filterMaxAmount}`
                : filterMinAmount
                  ? `A partir de R$ ${filterMinAmount}`
                  : `Até R$ ${filterMaxAmount}`}
              <X className="h-3 w-3 hover:text-foreground" />
            </Badge>
          )}
          {searchQuery && (
            <Badge
              variant="secondary"
              className="cursor-pointer gap-1 pr-1"
              onClick={clearSearch}
            >
              Busca: &quot;{searchQuery}&quot;
              <X className="h-3 w-3 hover:text-foreground" />
            </Badge>
          )}
        </div>
      )}

      {/* Transactions List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {transactions.length} {transactions.length !== 1 ? "transações" : "transação"}
          </CardTitle>
          {!loading && transactions.length > 0 && (
            <div className="flex flex-wrap gap-4 text-sm">
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Receitas:</span>
                <span className="font-semibold text-positive">+{formatCurrency(totalIncome)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Despesas:</span>
                <span className="font-semibold text-foreground">-{formatCurrency(totalExpense)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Saldo:</span>
                <span className={`font-semibold ${balance >= 0 ? "text-positive" : "text-destructive"}`}>
                  {formatCurrency(balance)}
                </span>
              </div>
            </div>
          )}
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-center text-muted-foreground">Carregando...</div>
          ) : transactions.length === 0 ? (
            <div className="text-center text-muted-foreground">
              Nenhuma transação encontrada
            </div>
          ) : (
            <div className="space-y-6">
              {groupedTransactions.map((group) => (
                <div key={group.label}>
                  <div className="mb-3 flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                      {group.label}
                    </h3>
                    <span className="text-xs text-muted-foreground">
                      ({group.transactions.length})
                    </span>
                  </div>
                  <div className="divide-y">
                    {group.transactions.map((transaction) => (
                      <div
                        key={transaction.id}
                        className="-mx-2 rounded-md px-2 py-3 transition-colors hover:bg-muted/60"
                      >
                        <div className="flex items-start gap-3">
                          {/* Category dot */}
                          <div
                            className="mt-1.5 h-3 w-3 flex-shrink-0 rounded-full bg-border"
                            style={transaction.category ? { backgroundColor: transaction.category.color } : undefined}
                          />

                          {/* Main content - grows to fill space */}
                          <div className="min-w-0 flex-1">
                            {/* Top row: description + amount */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="font-medium truncate">{transaction.description}</div>
                              </div>
                              <div
                                className={`flex-shrink-0 font-semibold ${
                                  transaction.type === "INCOME"
                                    ? "text-positive"
                                    : transaction.type === "TRANSFER"
                                    ? "text-muted-foreground"
                                    : "text-foreground"
                                }`}
                              >
                                {transaction.type === "INCOME" ? "+" : ""}
                                {formatCurrency(transaction.amount)}
                              </div>
                            </div>

                            {/* Middle row: metadata */}
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                              <span>{formatDate(transaction.date)}</span>
                              <span className="hidden sm:inline">-</span>
                              <span className="hidden sm:inline">{transaction.origin}</span>
                              {transaction.category && (
                                <>
                                  <span className="hidden sm:inline">-</span>
                                  <span className="hidden sm:inline">
                                    {transaction.category.name}
                                    {transaction.categoryTag && (
                                      <span className="text-muted-foreground"> · {transaction.categoryTag.name}</span>
                                    )}
                                  </span>
                                </>
                              )}
                              {/* Mobile: show origin and category as badges */}
                              <span className="sm:hidden text-xs bg-muted px-1.5 py-0.5 rounded">{transaction.origin}</span>
                              {transaction.category && (
                                <span className="sm:hidden text-xs bg-muted px-1.5 py-0.5 rounded">
                                  {transaction.category.name}
                                  {transaction.categoryTag && ` · ${transaction.categoryTag.name}`}
                                </span>
                              )}
                            </div>

                            {/* Bottom row: badges + actions */}
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-1">
                                {transaction.isInstallment && (
                                  <Badge variant="outline" className="text-xs">
                                    {transaction.currentInstallment}/
                                    {transaction.totalInstallments || transaction.installment?.totalInstallments}
                                  </Badge>
                                )}
                                {transaction.recurringExpenseId && (
                                  <Badge variant="outline" className="text-xs bg-muted text-muted-foreground border-border">
                                    <Repeat className="mr-1 h-3 w-3" />
                                    Recorrente
                                  </Badge>
                                )}
                                {transaction.isFixed && !transaction.recurringExpenseId && (
                                  <Badge variant="secondary" className="text-xs">Fixa</Badge>
                                )}
                                {transaction.tags && (() => {
                                  try {
                                    const tags = JSON.parse(transaction.tags);
                                    return tags.slice(0, 2).map((tag: string) => (
                                      <Badge
                                        key={tag}
                                        variant="outline"
                                        className="cursor-pointer border-transparent bg-muted text-muted-foreground hover:text-foreground text-xs"
                                        onClick={() => setFilterTag(tag)}
                                      >
                                        <Tag className="mr-1 h-3 w-3" />
                                        {tag}
                                      </Badge>
                                    ));
                                  } catch {
                                    return null;
                                  }
                                })()}
                              </div>

                              <div className="flex flex-shrink-0 gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => {
                                    setEditingTransaction(transaction);
                                    setIsFormOpen(true);
                                  }}
                                >
                                  <Pencil className="h-4 w-4 text-muted-foreground" />
                                </Button>
                                {!transaction.recurringExpenseId && !transaction.isInstallment && !transaction.installmentId && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    onClick={() => setMakingRecurring(transaction)}
                                    title="Tornar recorrente"
                                  >
                                    <Repeat className="h-4 w-4 text-muted-foreground" />
                                  </Button>
                                )}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => setDeletingId(transaction.id)}
                                >
                                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deletingId} onOpenChange={() => setDeletingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir esta transação? Esta ação não pode
              ser desfeita.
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

      {/* Make Recurring Confirmation */}
      <AlertDialog open={!!makingRecurring} onOpenChange={() => setMakingRecurring(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Tornar recorrente</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Deseja criar uma despesa recorrente a partir desta transação?
                </p>
                {makingRecurring && (
                  <div className="rounded-lg bg-muted/50 p-3 text-sm">
                    <p><strong>Descrição:</strong> {makingRecurring.description}</p>
                    <p><strong>Valor:</strong> {formatCurrency(Math.abs(makingRecurring.amount))}</p>
                    <p><strong>Dia do mês:</strong> {new Date(makingRecurring.date).getDate()}</p>
                    <p><strong>Origem:</strong> {makingRecurring.origin}</p>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  A transação será vinculada à nova despesa recorrente e marcada como fixa.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={recurringLoading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleMakeRecurring} disabled={recurringLoading}>
              {recurringLoading ? "Criando..." : "Criar recorrente"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Mobile Filter Drawer */}
      <FilterDrawer
        isOpen={showFilterDrawer}
        onClose={() => setShowFilterDrawer(false)}
        filters={{
          startDate: filterStartDate,
          endDate: filterEndDate,
          category: filterCategory,
          type: filterType,
          origin: filterOrigin,
          isFixed: filterFixed,
          isInstallment: filterInstallment,
          tag: filterTag,
          minAmount: filterMinAmount,
          maxAmount: filterMaxAmount,
        }}
        onApply={handleFilterDrawerApply}
        categories={categories}
        origins={origins}
        allTags={allTags}
      />
    </div>
  );
}

export default function TransactionsPage() {
  return (
    <Suspense fallback={<div className="flex h-full items-center justify-center"><div className="text-muted-foreground">Carregando...</div></div>}>
      <TransactionsContent />
    </Suspense>
  );
}
