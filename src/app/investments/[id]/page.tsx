"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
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
import { InvestmentCategoryBadge } from "@/components/InvestmentCategoryBadge";
import { Money } from "@/components/common";
import { Stat, StatGroup } from "@/components/ui/stat";
import { useToast } from "@/components/ui/use-toast";
import { formatCurrency, formatDate, toLocalDateString } from "@/lib/utils";
import { ArrowLeft, Pencil, Trash2, Plus, Minus, RefreshCw, Building2 } from "lucide-react";
import type { InvestmentWithTransactions, InvestmentTransaction } from "@/types";

interface InvestmentDetail extends InvestmentWithTransactions {
  totalReturn: number;
  totalReturnPercent: number;
  goalProgress: number | null;
}

export default function InvestmentDetailPage() {
  const router = useRouter();
  const params = useParams();
  const { toast } = useToast();
  const investmentId = params.id as string;

  const [investment, setInvestment] = useState<InvestmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Dialogs for actions
  const [updateValueDialogOpen, setUpdateValueDialogOpen] = useState(false);
  const [depositDialogOpen, setDepositDialogOpen] = useState(false);
  const [withdrawDialogOpen, setWithdrawDialogOpen] = useState(false);

  // Form states
  const [newValue, setNewValue] = useState("");
  const [depositAmount, setDepositAmount] = useState("");
  const [depositDate, setDepositDate] = useState(
    toLocalDateString(new Date())
  );
  const [depositNotes, setDepositNotes] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawDate, setWithdrawDate] = useState(
    toLocalDateString(new Date())
  );
  const [withdrawNotes, setWithdrawNotes] = useState("");
  const [formLoading, setFormLoading] = useState(false);

  useEffect(() => {
    fetchInvestment();
  }, [investmentId]);

  async function fetchInvestment() {
    try {
      setLoading(true);
      const res = await fetch(`/api/investments/${investmentId}`);
      if (!res.ok) {
        if (res.status === 404) {
          router.push("/investments");
          return;
        }
        throw new Error("Erro ao buscar investimento");
      }
      const data = await res.json();

      // Calculate totals
      const totalReturn =
        data.currentValue - data.totalInvested + data.totalWithdrawn;
      const totalReturnPercent =
        data.totalInvested > 0
          ? (totalReturn / data.totalInvested) * 100
          : 0;
      const goalProgress =
        data.goalAmount && data.goalAmount > 0
          ? (data.currentValue / data.goalAmount) * 100
          : null;

      setInvestment({
        ...data,
        totalReturn,
        totalReturnPercent,
        goalProgress,
      });
    } catch (error) {
      console.error("Error fetching investment:", error);
      toast({
        title: "Erro",
        description: "Erro ao carregar investimento",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/investments/${investmentId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Erro ao excluir investimento");

      toast({
        title: "Sucesso",
        description: "Investimento excluído com sucesso",
      });
      router.push("/investments");
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao excluir investimento",
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
      setDeleteDialogOpen(false);
    }
  }

  async function handleUpdateValue(e: React.FormEvent) {
    e.preventDefault();
    if (!newValue) return;

    setFormLoading(true);
    try {
      const res = await fetch(`/api/investments/${investmentId}/value`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentValue: parseFloat(newValue) }),
      });

      if (!res.ok) throw new Error("Erro ao atualizar valor");

      toast({
        title: "Sucesso",
        description: "Valor atualizado com sucesso",
      });

      setUpdateValueDialogOpen(false);
      setNewValue("");
      fetchInvestment();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao atualizar valor",
        variant: "destructive",
      });
    } finally {
      setFormLoading(false);
    }
  }

  async function handleDeposit(e: React.FormEvent) {
    e.preventDefault();
    if (!depositAmount) return;

    setFormLoading(true);
    try {
      const res = await fetch(`/api/investments/${investmentId}/deposit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: parseFloat(depositAmount),
          date: depositDate,
          notes: depositNotes || null,
        }),
      });

      if (!res.ok) throw new Error("Erro ao registrar aporte");

      toast({
        title: "Sucesso",
        description: "Aporte registrado com sucesso",
      });

      setDepositDialogOpen(false);
      setDepositAmount("");
      setDepositDate(toLocalDateString(new Date()));
      setDepositNotes("");
      fetchInvestment();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao registrar aporte",
        variant: "destructive",
      });
    } finally {
      setFormLoading(false);
    }
  }

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault();
    if (!withdrawAmount) return;

    setFormLoading(true);
    try {
      const res = await fetch(`/api/investments/${investmentId}/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: parseFloat(withdrawAmount),
          date: withdrawDate,
          notes: withdrawNotes || null,
        }),
      });

      if (!res.ok) throw new Error("Erro ao registrar resgate");

      toast({
        title: "Sucesso",
        description: "Resgate registrado com sucesso",
      });

      setWithdrawDialogOpen(false);
      setWithdrawAmount("");
      setWithdrawDate(toLocalDateString(new Date()));
      setWithdrawNotes("");
      fetchInvestment();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao registrar resgate",
        variant: "destructive",
      });
    } finally {
      setFormLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  if (!investment) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-muted-foreground">Investimento não encontrado</div>
      </div>
    );
  }

  const amountToGoal =
    investment.goalAmount && investment.goalAmount > investment.currentValue
      ? investment.goalAmount - investment.currentValue
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/investments">
            <Button variant="ghost" size="icon" className="min-h-[44px] min-w-[44px]">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <div>
            <h1 className="page-title">
              {investment.name}
            </h1>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <InvestmentCategoryBadge name={investment.category.name} />
              {investment.broker && (
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Building2 className="h-4 w-4" />
                  {investment.broker}
                </span>
              )}
            </div>
          </div>
        </div>
        <Link href={`/investments/${investmentId}/edit`}>
          <Button variant="outline" className="w-full sm:w-auto min-h-[44px]">
            <Pencil className="mr-2 h-4 w-4" />
            Editar
          </Button>
        </Link>
      </div>

      <StatGroup>
        <Stat label="Valor atual">
          <Money value={investment.currentValue} />
        </Stat>
        <Stat label="Total investido">
          <Money value={investment.totalInvested} />
        </Stat>
        <Stat
          label="Rendimento"
          hint={`${investment.totalReturnPercent.toFixed(2).replace(".", ",")}%`}
        >
          <Money value={investment.totalReturn} />
        </Stat>
      </StatGroup>

      {/* Goal Progress */}
      {investment.goalAmount && investment.goalProgress !== null && (
        <Section>
          <SectionHeader>
            <SectionTitle>Meta</SectionTitle>
          </SectionHeader>
          <SectionContent>
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Progresso</span>
                <span className="font-medium">
                  {investment.goalProgress.toFixed(1)}%
                </span>
              </div>
              <Progress
                value={Math.min(investment.goalProgress, 100)}
                />
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  {formatCurrency(investment.currentValue)} /{" "}
                  {formatCurrency(investment.goalAmount)}
                </span>
                {amountToGoal > 0 && (
                  <span className="text-muted-foreground">
                    Faltam {formatCurrency(amountToGoal)} para atingir a meta
                  </span>
                )}
              </div>
            </div>
          </SectionContent>
        </Section>
      )}

      {/* Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Button
          variant="outline"
          className="min-h-[44px]"
          onClick={() => {
            setNewValue(String(investment.currentValue));
            setUpdateValueDialogOpen(true);
          }}
        >
          <RefreshCw className="mr-2 h-4 w-4" />
          Atualizar Valor
        </Button>
        <Button
          className="min-h-[44px] bg-primary hover:bg-primary/90"
          onClick={() => setDepositDialogOpen(true)}
        >
          <Plus className="mr-2 h-4 w-4" />
          Novo aporte
        </Button>
        <Button
          variant="outline"
          className="min-h-[44px]"
          onClick={() => setWithdrawDialogOpen(true)}
        >
          <Minus className="mr-2 h-4 w-4" />
          Fazer Resgate
        </Button>
      </div>

      {/* Transaction History */}
      <Section>
        <SectionHeader>
          <SectionTitle>Histórico de transações</SectionTitle>
        </SectionHeader>
        <SectionContent>
          {investment.transactions.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">
              Nenhuma transação registrada
            </p>
          ) : (
            <div>
              {investment.transactions.map((transaction: InvestmentTransaction) => (
                <div
                  key={transaction.id}
                  className="flex items-center justify-between border-t py-3"
                >
                  <div className="flex items-center gap-3">
                    
                    <div>
                      <p className="font-medium">
                        {transaction.type === "DEPOSIT" ? "Aporte" : "Resgate"}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {formatDate(transaction.date)}
                      </p>
                      {transaction.notes && (
                        <p className="text-sm text-muted-foreground">
                          {transaction.notes}
                        </p>
                      )}
                    </div>
                  </div>
                  <span
                    className={`font-semibold ${
                      transaction.type === "DEPOSIT"
                        ? "text-positive"
                        : "text-foreground"
                    }`}
                  >
                    {transaction.type === "DEPOSIT" ? "+" : "-"}
                    {formatCurrency(transaction.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </SectionContent>
      </Section>

      {/* Description */}
      {investment.description && (
        <Section>
          <SectionHeader>
            <SectionTitle>Descrição</SectionTitle>
          </SectionHeader>
          <SectionContent>
            <p className="text-muted-foreground whitespace-pre-wrap">
              {investment.description}
            </p>
          </SectionContent>
        </Section>
      )}

      {/* Delete Button */}
      <div className="pt-4 border-t">
        <Button
          variant="ghost"
          className="w-full text-destructive hover:text-destructive hover:bg-destructive-soft min-h-[44px]"
          onClick={() => setDeleteDialogOpen(true)}
        >
          <Trash2 className="mr-2 h-4 w-4" />
          Excluir Investimento
        </Button>
      </div>

      {/* Update Value Dialog */}
      <Dialog open={updateValueDialogOpen} onOpenChange={setUpdateValueDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Atualizar valor</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleUpdateValue} className="space-y-4">
            <div>
              <Label htmlFor="newValue">Novo Valor Atual</Label>
              <Input
                id="newValue"
                type="number"
                step="0.01"
                min="0"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder="0,00"
              />
              <p className="text-sm text-muted-foreground mt-1">
                Atualiza o valor atual do investimento sem criar uma transação de aporte ou resgate.
              </p>
            </div>
            <div className="flex gap-2 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setUpdateValueDialogOpen(false)}
                className="flex-1"
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={formLoading} className="flex-1">
                {formLoading ? "Salvando..." : "Atualizar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deposit Dialog */}
      <Dialog open={depositDialogOpen} onOpenChange={setDepositDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo aporte</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleDeposit} className="space-y-4">
            <div>
              <Label htmlFor="depositAmount">Valor</Label>
              <Input
                id="depositAmount"
                type="number"
                step="0.01"
                min="0"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div>
              <Label htmlFor="depositDate">Data</Label>
              <Input
                id="depositDate"
                type="date"
                value={depositDate}
                onChange={(e) => setDepositDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="depositNotes">Observações (opcional)</Label>
              <Input
                id="depositNotes"
                value={depositNotes}
                onChange={(e) => setDepositNotes(e.target.value)}
                placeholder="Ex: Aporte mensal"
              />
            </div>
            <div className="flex gap-2 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDepositDialogOpen(false)}
                className="flex-1"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={formLoading}
                className="flex-1 bg-primary hover:bg-primary/90"
              >
                {formLoading ? "Salvando..." : "Registrar Aporte"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Withdraw Dialog */}
      <Dialog open={withdrawDialogOpen} onOpenChange={setWithdrawDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Fazer resgate</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleWithdraw} className="space-y-4">
            <div>
              <Label htmlFor="withdrawAmount">Valor</Label>
              <Input
                id="withdrawAmount"
                type="number"
                step="0.01"
                min="0"
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div>
              <Label htmlFor="withdrawDate">Data</Label>
              <Input
                id="withdrawDate"
                type="date"
                value={withdrawDate}
                onChange={(e) => setWithdrawDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="withdrawNotes">Observações (opcional)</Label>
              <Input
                id="withdrawNotes"
                value={withdrawNotes}
                onChange={(e) => setWithdrawNotes(e.target.value)}
                placeholder="Ex: Resgate para emergencia"
              />
            </div>
            <div className="flex gap-2 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setWithdrawDialogOpen(false)}
                className="flex-1"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={formLoading}
                className="flex-1 bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {formLoading ? "Salvando..." : "Registrar Resgate"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir este investimento? Esta ação não pode ser desfeita. As transações vinculadas serão mantidas no histórico.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive"
              disabled={deleting}
            >
              {deleting ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
