"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { formatCurrency, formatDate } from "@/lib/utils";
import { Trash2, RotateCcw, AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Transaction } from "@/types";

export default function TrashPage() {
  const { toast } = useToast();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [cleaningOld, setCleaningOld] = useState(false);
  const [expandedCard, setExpandedCard] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      setLoading(true);
      const res = await fetch("/api/transactions/trash");
      const data = await res.json();
      setTransactions(data);
    } catch (error) {
      console.error("Error fetching deleted transactions:", error);
      toast({
        title: "Erro",
        description: "Erro ao carregar transações excluídas",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleRestore(id: string) {
    setRestoringId(id);
    try {
      const res = await fetch("/api/transactions/trash", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });

      if (!res.ok) throw new Error();

      toast({
        title: "Sucesso",
        description: "Transação restaurada com sucesso",
      });
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao restaurar transação",
        variant: "destructive",
      });
    } finally {
      setRestoringId(null);
    }
  }

  async function handlePermanentDelete() {
    if (!deletingId) return;

    try {
      const res = await fetch(`/api/transactions/trash?id=${deletingId}`, {
        method: "DELETE",
      });

      if (!res.ok) throw new Error();

      toast({
        title: "Sucesso",
        description: "Transação excluída permanentemente",
      });
      setDeletingId(null);
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao excluir transação permanentemente",
        variant: "destructive",
      });
    }
  }

  async function handleCleanOld() {
    setCleaningOld(true);
    try {
      const res = await fetch("/api/transactions/trash?cleanOld=true", {
        method: "DELETE",
      });

      if (!res.ok) throw new Error();

      const data = await res.json();
      toast({
        title: "Sucesso",
        description: data.message,
      });
      fetchData();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Erro ao limpar transações antigas",
        variant: "destructive",
      });
    } finally {
      setCleaningOld(false);
    }
  }

  function getDaysAgo(deletedAt: Date | string | null): number {
    if (!deletedAt) return 0;
    const deleted = new Date(deletedAt);
    const now = new Date();
    const diff = now.getTime() - deleted.getTime();
    return Math.floor(diff / (1000 * 60 * 60 * 24));
  }

  const oldTransactions = transactions.filter(t => getDaysAgo(t.deletedAt) >= 30);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="page-title">Lixeira</h1>
          <p className="text-muted-foreground">
            Transações excluídas podem ser restauradas ou removidas permanentemente
          </p>
        </div>
        {oldTransactions.length > 0 && (
          <Button
            variant="outline"
            onClick={handleCleanOld}
            disabled={cleaningOld}
            className="text-destructive border-destructive/30 hover:bg-destructive-soft"
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Limpar itens antigos ({oldTransactions.length})
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trash2 className="h-5 w-5 text-muted-foreground" />
            {transactions.length} {transactions.length !== 1 ? "transações" : "transação"} na lixeira
          </CardTitle>
          <CardDescription>
            Itens são mantidos por 30 dias antes de serem excluídos automaticamente
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-center text-muted-foreground py-8">Carregando...</div>
          ) : transactions.length === 0 ? (
            <div className="text-center text-muted-foreground py-8">
              A lixeira está vazia
            </div>
          ) : (
            <>
              {/* Mobile Card View */}
              <div className="md:hidden space-y-3">
                {transactions.map((transaction) => {
                  const daysAgo = getDaysAgo(transaction.deletedAt);
                  const isOld = daysAgo >= 30;
                  const isExpanded = expandedCard === transaction.id;
                  const amountColor =
                    transaction.type === "INCOME"
                      ? "text-positive"
                      : transaction.type === "TRANSFER"
                      ? "text-muted-foreground"
                      : "text-foreground";

                  return (
                    <div
                      key={transaction.id}
                      className={`rounded-md p-4 opacity-75 ${
                        isOld ? "bg-destructive-soft" : "bg-muted/50"
                      }`}
                    >
                      <div
                        className="cursor-pointer"
                        onClick={() => setExpandedCard(isExpanded ? null : transaction.id)}
                      >
                        {/* Row 1: Category dot + Description */}
                        <div className="flex items-start gap-2 mb-2">
                          {transaction.category && (
                            <div
                              className="h-3 w-3 rounded-full mt-1 flex-shrink-0 opacity-50"
                              style={{ backgroundColor: transaction.category.color }}
                            />
                          )}
                          <p className="font-medium text-muted-foreground truncate flex-1">
                            {transaction.description}
                          </p>
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          )}
                        </div>

                        {/* Row 2: Date and Amount */}
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm text-muted-foreground">
                            {formatDate(transaction.date)}
                          </span>
                          <span className={`font-semibold opacity-50 ${amountColor}`}>
                            {transaction.type === "INCOME" ? "+" : ""}
                            {formatCurrency(transaction.amount)}
                          </span>
                        </div>

                        {/* Row 3: Badges */}
                        <div className="flex flex-wrap items-center gap-2">
                          {transaction.origin && (
                            <Badge variant="outline" className="text-xs bg-muted/50">
                              {transaction.origin}
                            </Badge>
                          )}
                          {transaction.category && (
                            <Badge
                              variant="outline"
                              className="text-xs"
                              style={{
                                backgroundColor: transaction.category.color
                                  ? `${transaction.category.color}15`
                                  : undefined,
                                borderColor: transaction.category.color || undefined,
                                color: transaction.category.color || undefined,
                              }}
                            >
                              {transaction.category.name}
                            </Badge>
                          )}
                          <span className="text-xs text-muted-foreground">
                            Excluído há {daysAgo} dia{daysAgo !== 1 ? "s" : ""}
                          </span>
                          {isOld && (
                            <span className="text-xs text-destructive font-medium flex items-center">
                              <AlertTriangle className="h-3 w-3 mr-1" />
                              Será removido
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Expanded Actions */}
                      {isExpanded && (
                        <div className="mt-4 pt-3 border-t flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRestore(transaction.id);
                            }}
                            disabled={restoringId === transaction.id}
                            className="flex-1"
                          >
                            <RotateCcw className="h-4 w-4 mr-1" />
                            Restaurar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeletingId(transaction.id);
                            }}
                            className="text-destructive hover:text-destructive hover:bg-destructive-soft"
                          >
                            <Trash2 className="h-4 w-4 mr-1" />
                            Excluir
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop List View */}
              <div className="hidden md:block space-y-2">
                {transactions.map((transaction) => {
                  const daysAgo = getDaysAgo(transaction.deletedAt);
                  const isOld = daysAgo >= 30;

                  return (
                    <div
                      key={transaction.id}
                      className={`flex items-center justify-between rounded-md p-4 ${
                        isOld ? "bg-destructive-soft" : "bg-muted/50 hover:bg-muted"
                      }`}
                    >
                      <div className="flex items-center gap-4">
                        {transaction.category && (
                          <div
                            className="h-4 w-4 rounded-full opacity-50"
                            style={{ backgroundColor: transaction.category.color }}
                          />
                        )}
                        <div>
                          <div className="font-medium text-muted-foreground">
                            {transaction.description}
                          </div>
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <span>{formatDate(transaction.date)}</span>
                            <span>-</span>
                            <span>{transaction.origin}</span>
                            {transaction.category && (
                              <>
                                <span>-</span>
                                <span>{transaction.category.name}</span>
                              </>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">
                            Excluído há {daysAgo} dia{daysAgo !== 1 ? "s" : ""}
                            {isOld && (
                              <span className="ml-2 text-destructive font-medium">
                                <AlertTriangle className="inline h-3 w-3 mr-1" />
                                Será removido em breve
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div
                          className={`min-w-[100px] text-right font-semibold opacity-50 ${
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

                        <div className="flex gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleRestore(transaction.id)}
                            disabled={restoringId === transaction.id}
                          >
                            <RotateCcw className="mr-1 h-4 w-4" />
                            Restaurar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeletingId(transaction.id)}
                            className="text-destructive hover:text-destructive hover:bg-destructive-soft"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Permanent Delete Confirmation */}
      <AlertDialog open={!!deletingId} onOpenChange={() => setDeletingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir permanentemente</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. A transação será removida permanentemente
              e não poderá ser recuperada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handlePermanentDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir Permanentemente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
