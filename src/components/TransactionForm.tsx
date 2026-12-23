"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { CategoryIcon, SegmentedControl } from "@/components/common";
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
import { useToast } from "@/components/ui/use-toast";
import type { Transaction, Category, Origin } from "@/types";
import type { TransferDirection } from "@/lib/transaction-amount";
import { toLocalDateString } from "@/lib/utils";

const TRANSFER_DIRECTIONS = [
  { value: "OUT", label: "Saiu da conta" },
  { value: "IN", label: "Entrou na conta" },
] as const;

interface Props {
  categories: Category[];
  origins: Origin[];
  transaction?: Transaction | null;
  onSuccess: () => void;
  onCancel: () => void;
}

export function TransactionForm({
  categories,
  origins,
  transaction,
  onSuccess,
  onCancel,
}: Props) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  const [description, setDescription] = useState(transaction?.description || "");
  const [amount, setAmount] = useState(
    transaction ? String(Math.abs(transaction.amount)) : ""
  );
  const [date, setDate] = useState(
    transaction
      ? toLocalDateString(new Date(transaction.date))
      : toLocalDateString(new Date())
  );
  const [type, setType] = useState<"INCOME" | "EXPENSE" | "TRANSFER">(
    transaction?.type as "INCOME" | "EXPENSE" | "TRANSFER" || "EXPENSE"
  );
  const [transferDirection, setTransferDirection] = useState<TransferDirection>(
    transaction && transaction.type !== "EXPENSE" && transaction.amount > 0 ? "IN" : "OUT"
  );
  const [origin, setOrigin] = useState(transaction?.origin || "");
  const [categoryId, setCategoryId] = useState(transaction?.categoryId || "");
  const [isFixed, setIsFixed] = useState(transaction?.isFixed || false);
  const [isInstallment, setIsInstallment] = useState(transaction?.isInstallment || false);
  const [currentInstallment, setCurrentInstallment] = useState(
    transaction?.currentInstallment ? String(transaction.currentInstallment) : "1"
  );
  const [totalInstallments, setTotalInstallments] = useState(
    transaction?.totalInstallments
      ? String(transaction.totalInstallments)
      : transaction?.installment?.totalInstallments
      ? String(transaction.installment.totalInstallments)
      : "2"
  );
  const [tagsInput, setTagsInput] = useState(
    transaction?.tags ? JSON.parse(transaction.tags).join(", ") : ""
  );
  const [isPrivate, setIsPrivate] = useState(
    transaction?.isPrivate || false
  );
  // Id de quem está usando o app, conhecido só quando a pessoa participa de algum espaço.
  const [memberId, setMemberId] = useState<string | null>(null);
  // Em um espaço, a API só aceita a mudança de quem criou o lançamento.
  const canChangePrivacy = !transaction?.spaceId || transaction.createdByUserId === memberId;

  useEffect(() => {
    fetch("/api/spaces")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setMemberId(data[0].userId);
        }
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!description || !amount || !date || !origin) {
      toast({
        title: "Erro",
        description: "Preencha todos os campos obrigatórios",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);

    // Process tags - split by comma and trim
    const tagsArray = tagsInput
      .split(",")
      .map((t: string) => t.trim())
      .filter((t: string) => t.length > 0);

    try {
      const payload = {
        description,
        amount: parseFloat(amount),
        date,
        type,
        ...(type === "TRANSFER" && { transferDirection }),
        origin,
        categoryId: categoryId || null,
        isFixed,
        isInstallment,
        currentInstallment: isInstallment ? parseInt(currentInstallment) : null,
        totalInstallments: isInstallment ? parseInt(totalInstallments) : null,
        installmentAmount: isInstallment && !transaction ? parseFloat(amount) : undefined,
        tags: tagsArray.length > 0 ? tagsArray : null,
        isPrivate,
      };

      const url = transaction
        ? `/api/transactions/${transaction.id}`
        : "/api/transactions";

      const res = await fetch(url, {
        method: transaction ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error("Erro ao salvar transação");
      }

      toast({
        title: "Sucesso",
        description: transaction
          ? "Transação atualizada com sucesso"
          : isInstallment
          ? `${parseInt(totalInstallments) - parseInt(currentInstallment) + 1} parcelas criadas com sucesso`
          : "Transação criada com sucesso",
      });

      onSuccess();
    } catch (error) {
      toast({
        title: "Erro",
        description: "Ocorreu um erro ao salvar a transação",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div
          className={`cursor-pointer rounded-md border p-2.5 text-center transition-colors ${
            type === "EXPENSE"
              ? "border-foreground bg-muted text-foreground"
              : "border-border hover:border-foreground/30"
          }`}
          onClick={() => setType("EXPENSE")}
        >
          Despesa
        </div>
        <div
          className={`cursor-pointer rounded-md border p-2.5 text-center transition-colors ${
            type === "INCOME"
              ? "border-foreground bg-muted text-foreground"
              : "border-border hover:border-foreground/30"
          }`}
          onClick={() => setType("INCOME")}
        >
          Receita
        </div>
        <div
          className={`cursor-pointer rounded-md border p-2.5 text-center transition-colors ${
            type === "TRANSFER"
              ? "border-border bg-muted text-foreground"
              : "border-border hover:border-foreground/30"
          }`}
          onClick={() => setType("TRANSFER")}
        >
          Transferência
        </div>
      </div>

      {type === "TRANSFER" && (
        <SegmentedControl
          label="Sentido da transferência"
          options={TRANSFER_DIRECTIONS}
          value={transferDirection}
          onChange={setTransferDirection}
          className="md:w-full"
        />
      )}

      <div>
        <Label htmlFor="description">Descrição *</Label>
        <Input
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Ex: Supermercado"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="amount">Valor *</Label>
          <CurrencyInput
            id="amount"
            value={amount}
            onChange={setAmount}
            className="w-full"
          />
        </div>

        <div>
          <Label htmlFor="date">Data *</Label>
          <Input
            id="date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full"
          />
        </div>
      </div>

      <div>
        <Label htmlFor="origin">Origem *</Label>
        <Select value={origin} onValueChange={setOrigin}>
          <SelectTrigger>
            <SelectValue placeholder="Selecione a origem" />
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
        <Label htmlFor="category">Categoria</Label>
        <Select value={categoryId} onValueChange={setCategoryId}>
          <SelectTrigger>
            <SelectValue placeholder="Selecione a categoria" />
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

      <div>
        <Label htmlFor="tags">Tags (opcional)</Label>
        <Input
          id="tags"
          value={tagsInput}
          onChange={(e) => setTagsInput(e.target.value)}
          placeholder="Ex: trabalho, viagem, reunião"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Separe as tags por vírgula
        </p>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Switch
            id="isFixed"
            checked={isFixed}
            onCheckedChange={setIsFixed}
            disabled={isInstallment}
          />
          <Label htmlFor="isFixed">Despesa fixa mensal</Label>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Switch
            id="isInstallment"
            checked={isInstallment}
            onCheckedChange={(checked) => {
              setIsInstallment(checked);
              if (checked) setIsFixed(false);
            }}
            disabled={!!transaction?.installmentId}
          />
          <Label htmlFor="isInstallment">Compra parcelada</Label>
          {transaction?.installmentId && (
            <span className="text-xs text-muted-foreground">(vinculada a grupo)</span>
          )}
        </div>

        {isInstallment && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="currentInstallment">Parcela atual</Label>
              <Input
                id="currentInstallment"
                type="number"
                inputMode="numeric"
                min="1"
                max={totalInstallments}
                value={currentInstallment}
                onChange={(e) => setCurrentInstallment(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="totalInstallments">Total de parcelas</Label>
              <Input
                id="totalInstallments"
                type="number"
                inputMode="numeric"
                min="2"
                max="48"
                value={totalInstallments}
                onChange={(e) => setTotalInstallments(e.target.value)}
              />
            </div>
            {!transaction && (
              <p className="sm:col-span-2 text-xs text-muted-foreground">
                {parseInt(currentInstallment) > 1
                  ? `Serão criadas ${parseInt(totalInstallments) - parseInt(currentInstallment) + 1} parcelas (${currentInstallment}/${totalInstallments} a ${totalInstallments}/${totalInstallments}) de `
                  : `Serão criadas ${totalInstallments} parcelas de `}
                {amount
                  ? new Intl.NumberFormat("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    }).format(parseFloat(amount))
                  : "R$ 0,00"}
              </p>
            )}
            {transaction && !transaction.installmentId && (
              <p className="sm:col-span-2 text-xs text-muted-foreground">
                Parcela {currentInstallment} de {totalInstallments}
              </p>
            )}
          </div>
        )}
      </div>

      {memberId && (
        <div>
          <div className="flex items-center gap-2">
            <Switch
              id="isPrivate"
              checked={isPrivate}
              onCheckedChange={setIsPrivate}
              disabled={!canChangePrivacy}
              aria-describedby={canChangePrivacy ? undefined : "isPrivateNote"}
            />
            <Label
              htmlFor="isPrivate"
              title="Transações privadas não aparecem nos espaços compartilhados."
            >
              Transação privada
            </Label>
          </div>
          {!canChangePrivacy && (
            <p id="isPrivateNote" className="mt-1 text-xs text-muted-foreground">
              Só quem criou pode mudar.
            </p>
          )}
        </div>
      )}

      <div className="flex gap-2 pt-4">
        <Button type="button" variant="outline" onClick={onCancel} className="flex-1">
          Cancelar
        </Button>
        <Button type="submit" disabled={loading} className="flex-1">
          {loading ? "Salvando..." : transaction ? "Atualizar" : "Criar"}
        </Button>
      </div>
    </form>
  );
}
