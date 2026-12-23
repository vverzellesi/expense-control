"use client";

import { useEffect, useState } from "react";
import { CategoryIcon, EmptyState } from "@/components/common";
import { Stat, StatGroup } from "@/components/ui/stat";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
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
import { InvestmentCard } from "@/components/InvestmentCard";
import { InvestmentForm } from "@/components/InvestmentForm";
import { formatCurrency } from "@/lib/utils";
import { Plus, Pencil, Trash2, ShieldAlert } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import type { Investment, InvestmentCategory, InvestmentSummary } from "@/types";

type SortOption = "name" | "value" | "return" | "recent";

export default function InvestmentsPage() {
  const { toast } = useToast();
  const permissions = useSpacePermissions();
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [categories, setCategories] = useState<InvestmentCategory[]>([]);
  const [summary, setSummary] = useState<InvestmentSummary | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortOption>("recent");

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingInvestment, setEditingInvestment] = useState<Investment | null>(null);
  const [deletingInvestment, setDeletingInvestment] = useState<Investment | null>(null);

  // Operation modals
  const [depositInvestment, setDepositInvestment] = useState<Investment | null>(null);
  const [withdrawInvestment, setWithdrawInvestment] = useState<Investment | null>(null);
  const [updateValueInvestment, setUpdateValueInvestment] = useState<Investment | null>(null);

  // Operation form state
  const [operationAmount, setOperationAmount] = useState("");
  const [operationLoading, setOperationLoading] = useState(false);

  useEffect(() => {
    fetchData();
    fetchCategories();
    fetchSummary();
  }, []);

  useEffect(() => {
    fetchData();
  }, [filterCategory]);

  async function fetchData() {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (filterCategory && filterCategory !== "all") {
        params.set("categoryId", filterCategory);
      }

      const res = await fetch(`/api/investments?${params.toString()}`);
      if (!res.ok) {
        throw new Error("Failed to fetch investments");
      }
      const data = await res.json();
      setInvestments(data);
    } catch (error) {
      console.error("Error fetching investments:", error);
      toast({
        title: "Erro",
        description: "Erro ao carregar investimentos",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  async function fetchCategories() {
    try {
      const res = await fetch("/api/investment-categories");
      if (!res.ok) {
        throw new Error("Failed to fetch categories");
      }
      const data = await res.json();
      setCategories(data);
    } catch (error) {
      console.error("Error fetching categories:", error);
    }
  }

  async function fetchSummary() {
    try {
      const res = await fetch("/api/investments/summary");
      if (!res.ok) {
        throw new Error("Failed to fetch investment summary");
      }
      const data = await res.json();
      setSummary(data);
    } catch (error) {
      console.error("Error fetching investment summary:", error);
    }
  }

  function handleFormSuccess() {
    setIsFormOpen(false);
    setEditingInvestment(null);
    fetchData();
    fetchSummary();
  }

  function handleEdit(investment: Investment) {
    setEditingInvestment(investment);
    setIsFormOpen(true);
  }

  async function handleDelete() {
    if (!deletingInvestment) return;

    try {
      const res = await fetch(`/api/investments/${deletingInvestment.id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        throw new Error("Erro ao excluir investimento");
      }

      toast({
        title: "Sucesso",
        description: "Investimento excluído com sucesso",
      });

      setDeletingInvestment(null);
      fetchData();
      fetchSummary();
    } catch (error) {
      toast({
        title: "Erro",
        description: error instanceof Error ? error.message : "Erro ao excluir investimento",
        variant: "destructive",
      });
    }
  }

  async function handleDeposit() {
    if (!depositInvestment || !operationAmount) return;

    const amount = parseFloat(operationAmount);
    if (isNaN(amount) || amount <= 0) {
      toast({
        title: "Erro",
        description: "Informe um valor válido maior que zero",
        variant: "destructive",
      });
      return;
    }

    setOperationLoading(true);
    try {
      const res = await fetch(`/api/investments/${depositInvestment.id}/deposit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Erro ao realizar aporte");
      }

      toast({
        title: "Sucesso",
        description: `Aporte de ${formatCurrency(amount)} realizado com sucesso`,
      });

      setDepositInvestment(null);
      setOperationAmount("");
      fetchData();
      fetchSummary();
    } catch (error) {
      toast({
        title: "Erro",
        description: error instanceof Error ? error.message : "Erro ao realizar aporte",
        variant: "destructive",
      });
    } finally {
      setOperationLoading(false);
    }
  }

  async function handleWithdraw() {
    if (!withdrawInvestment || !operationAmount) return;

    const amount = parseFloat(operationAmount);
    if (isNaN(amount) || amount <= 0) {
      toast({
        title: "Erro",
        description: "Informe um valor válido maior que zero",
        variant: "destructive",
      });
      return;
    }

    if (amount > withdrawInvestment.currentValue) {
      toast({
        title: "Erro",
        description: "O valor do resgate não pode ser maior que o valor atual",
        variant: "destructive",
      });
      return;
    }

    setOperationLoading(true);
    try {
      const res = await fetch(`/api/investments/${withdrawInvestment.id}/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Erro ao realizar resgate");
      }

      toast({
        title: "Sucesso",
        description: `Resgate de ${formatCurrency(amount)} realizado com sucesso`,
      });

      setWithdrawInvestment(null);
      setOperationAmount("");
      fetchData();
      fetchSummary();
    } catch (error) {
      toast({
        title: "Erro",
        description: error instanceof Error ? error.message : "Erro ao realizar resgate",
        variant: "destructive",
      });
    } finally {
      setOperationLoading(false);
    }
  }

  async function handleUpdateValue() {
    if (!updateValueInvestment || !operationAmount) return;

    const newValue = parseFloat(operationAmount);
    if (isNaN(newValue) || newValue < 0) {
      toast({
        title: "Erro",
        description: "Informe um valor válido",
        variant: "destructive",
      });
      return;
    }

    setOperationLoading(true);
    try {
      const res = await fetch(`/api/investments/${updateValueInvestment.id}/value`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentValue: newValue }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Erro ao atualizar valor");
      }

      toast({
        title: "Sucesso",
        description: "Valor atualizado com sucesso",
      });

      setUpdateValueInvestment(null);
      setOperationAmount("");
      fetchData();
      fetchSummary();
    } catch (error) {
      toast({
        title: "Erro",
        description: error instanceof Error ? error.message : "Erro ao atualizar valor",
        variant: "destructive",
      });
    } finally {
      setOperationLoading(false);
    }
  }

  // Sort investments
  function getSortedInvestments() {
    const sorted = [...investments];
    switch (sortBy) {
      case "name":
        return sorted.sort((a, b) => a.name.localeCompare(b.name));
      case "value":
        return sorted.sort((a, b) => b.currentValue - a.currentValue);
      case "return":
        return sorted.sort((a, b) => b.totalReturnPercent - a.totalReturnPercent);
      case "recent":
      default:
        return sorted; // Already sorted by createdAt desc from API
    }
  }

  const sortedInvestments = getSortedInvestments();

  if (!permissions.loading && !permissions.canViewInvestments) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <ShieldAlert className="h-12 w-12 text-muted-foreground mb-4" />
        <h2 className="text-xl font-semibold text-foreground">Sem acesso</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Você não tem permissão para visualizar investimentos neste espaço.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="page-title">Investimentos</h1>
        <Button variant="outline" onClick={() => setIsFormOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          <span className="hidden sm:inline">Novo investimento</span>
          <span className="sm:hidden">Novo</span>
        </Button>
      </div>

      {/* Summary Cards */}
      <StatGroup>
        {/* Patrimônio Total */}
        <Stat label="Patrimônio total" hint={<>{summary?.investmentCount || 0} investimento{(summary?.investmentCount || 0) !== 1 ? "s" : ""}</>}>
          {summary ? formatCurrency(summary.totalValue) : "R$ 0,00"}
        </Stat>

        {/* Total Investido */}
        <Stat label="Total investido" hint={<>{summary && summary.totalWithdrawn > 0 && (
              <>
                Retirado: {formatCurrency(summary.totalWithdrawn)}
              </>
            )}</>}>
          {summary ? formatCurrency(summary.totalInvested) : "R$ 0,00"}
        </Stat>

        {/* Rendimento Total */}
        <Stat label="Rendimento total" hint={`${summary?.totalReturnPercent?.toFixed(2).replace('.', ',') ?? '0,00'}%`}>
          {summary ? formatCurrency(summary.totalReturn) : "R$ 0,00"}
        </Stat>
      </StatGroup>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-4">
            <div className="w-full sm:w-auto">
              <Label>Categoria</Label>
              <Select value={filterCategory} onValueChange={setFilterCategory}>
                <SelectTrigger className="border-border w-full sm:w-[200px]">
                  <SelectValue placeholder="Todas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas</SelectItem>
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

            <div className="w-full sm:w-auto">
              <Label>Ordenar por</Label>
              <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
                <SelectTrigger className="border-border w-full sm:w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="recent">Mais Recentes</SelectItem>
                  <SelectItem value="name">Nome</SelectItem>
                  <SelectItem value="value">Maior Valor</SelectItem>
                  <SelectItem value="return">Maior Rendimento</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        
      {/* Investment List */}
      {loading ? (
        <div className="text-center text-muted-foreground py-8">Carregando...</div>
      ) : sortedInvestments.length === 0 ? (
        <EmptyState
          title="Nenhum investimento encontrado"
          description={
            filterCategory !== "all"
              ? "Tente outra categoria ou crie um novo investimento."
              : "Registre seus investimentos para acompanhar seu patrimônio."
          }
          action={
            <Button variant="outline" onClick={() => setIsFormOpen(true)}>
              Criar investimento
            </Button>
          }
        />
      ) : (
        <div>
          {sortedInvestments.map((investment) => (
            <InvestmentCard
              key={investment.id}
              investment={investment}
              onUpdateValue={(inv) => {
                setUpdateValueInvestment(inv);
                setOperationAmount(String(inv.currentValue));
              }}
              onDeposit={(inv) => {
                setDepositInvestment(inv);
                setOperationAmount("");
              }}
              onWithdraw={(inv) => {
                setWithdrawInvestment(inv);
                setOperationAmount("");
              }}
              actions={
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Editar ${investment.name}`}
                    onClick={() => handleEdit(investment)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Excluir ${investment.name}`}
                    onClick={() => setDeletingInvestment(investment)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </>
              }
            />
          ))}
        </div>
      )}

      {/* Investment Form Modal */}
      {isFormOpen && (
        <InvestmentForm
          investment={editingInvestment}
          categories={categories}
          onSuccess={handleFormSuccess}
          onCancel={() => {
            setIsFormOpen(false);
            setEditingInvestment(null);
          }}
        />
      )}

      {/* Delete Confirmation */}
      <AlertDialog
        open={!!deletingInvestment}
        onOpenChange={() => setDeletingInvestment(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir o investimento &quot;{deletingInvestment?.name}&quot;?
              Esta ação não pode ser desfeita e todo o histórico de transações será perdido.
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

      {/* Deposit Modal */}
      <Dialog
        open={!!depositInvestment}
        onOpenChange={() => {
          setDepositInvestment(null);
          setOperationAmount("");
        }}
      >
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Realizar aporte</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-sm text-muted-foreground">Investimento</p>
              <p className="font-medium">{depositInvestment?.name}</p>
              <p className="text-sm text-muted-foreground">
                Valor atual: {depositInvestment ? formatCurrency(depositInvestment.currentValue) : ""}
              </p>
            </div>
            <div>
              <Label htmlFor="deposit-amount">Valor do Aporte *</Label>
              <CurrencyInput
                id="deposit-amount"
                value={operationAmount}
                onChange={setOperationAmount}
              />
            </div>
            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  setDepositInvestment(null);
                  setOperationAmount("");
                }}
                className="flex-1"
                disabled={operationLoading}
              >
                Cancelar
              </Button>
              <Button
                onClick={handleDeposit}
                className="flex-1"
                disabled={operationLoading || !operationAmount}
              >
                {operationLoading ? "Processando..." : "Confirmar Aporte"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Withdraw Modal */}
      <Dialog
        open={!!withdrawInvestment}
        onOpenChange={() => {
          setWithdrawInvestment(null);
          setOperationAmount("");
        }}
      >
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Realizar resgate</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-sm text-muted-foreground">Investimento</p>
              <p className="font-medium">{withdrawInvestment?.name}</p>
              <p className="text-sm text-muted-foreground">
                Valor disponível: {withdrawInvestment ? formatCurrency(withdrawInvestment.currentValue) : ""}
              </p>
            </div>
            <div>
              <Label htmlFor="withdraw-amount">Valor do Resgate *</Label>
              <CurrencyInput
                id="withdraw-amount"
                value={operationAmount}
                onChange={setOperationAmount}
              />
            </div>
            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  setWithdrawInvestment(null);
                  setOperationAmount("");
                }}
                className="flex-1"
                disabled={operationLoading}
              >
                Cancelar
              </Button>
              <Button
                onClick={handleWithdraw}
                className="flex-1"
                disabled={operationLoading || !operationAmount}
              >
                {operationLoading ? "Processando..." : "Confirmar Resgate"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Update Value Modal */}
      <Dialog
        open={!!updateValueInvestment}
        onOpenChange={() => {
          setUpdateValueInvestment(null);
          setOperationAmount("");
        }}
      >
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Atualizar valor</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-sm text-muted-foreground">Investimento</p>
              <p className="font-medium">{updateValueInvestment?.name}</p>
              <p className="text-sm text-muted-foreground">
                Valor atual: {updateValueInvestment ? formatCurrency(updateValueInvestment.currentValue) : ""}
              </p>
            </div>
            <div>
              <Label htmlFor="new-value">Novo Valor *</Label>
              <CurrencyInput
                id="new-value"
                value={operationAmount}
                onChange={setOperationAmount}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Use esta opção para atualizar o valor de mercado do investimento
                (rendimentos, valorização/desvalorização).
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  setUpdateValueInvestment(null);
                  setOperationAmount("");
                }}
                className="flex-1"
                disabled={operationLoading}
              >
                Cancelar
              </Button>
              <Button
                onClick={handleUpdateValue}
                className="flex-1"
                disabled={operationLoading || !operationAmount}
              >
                {operationLoading ? "Processando..." : "Atualizar Valor"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
