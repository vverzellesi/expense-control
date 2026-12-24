"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ComparisonBar, DetailPanel, Money, monthName } from "@/components/common";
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
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import type {
  CommitmentsResponse,
  InstallmentCommitment,
  RecurringCommitment,
  UnlinkedCharge,
} from "@/lib/commitments/types";
import { cn, formatDate, toLocalDateString } from "@/lib/utils";
import type { RecurringExpense, Transaction } from "@/types";
import { merchantLabel } from "@/lib/merchant-display";
import {
  duplicateFor,
  formatAmount,
  increaseFor,
  isRelevantIncrease,
  monthInText,
  parseMonth,
  toMonthKey,
  type CommitmentSource,
} from "./month-view";
import { shiftMonth } from "@/components/common/month";

interface CommitmentDetailProps {
  data: CommitmentsResponse;
  today: string;
  source: CommitmentSource | null;
  canEdit: boolean;
  onSelect: (source: CommitmentSource | null) => void;
  /** Recarrega os compromissos depois de uma ação. */
  onChanged: () => void;
}

/** Painel do compromisso, com histórico e ações. */
export function CommitmentDetail(props: CommitmentDetailProps) {
  const { source } = props;
  if (!source) return null;
  if (source.type === "recurring") return <RecurringDetail key={source.item.id} {...props} item={source.item} />;
  if (source.type === "installment") return <InstallmentDetail key={source.item.id} {...props} item={source.item} />;
  return <UnlinkedDetail {...props} item={source.item} />;
}

const joinText = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(" · ");

/** Descrição como veio do banco ou do cadastro, só quando o nome exibido é outro. */
const originalRow = (description: string): [string, ReactNode][] =>
  merchantLabel(description) === description ? [] : [["Descrição original", description]];

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="mt-4 border-b">
      {rows.map(([label, value]) => (
        <div key={label} className="flex min-h-[42px] items-center justify-between gap-4 border-t py-2">
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className="min-w-0 truncate text-right font-medium" title={typeof value === "string" ? value : undefined}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

interface HistoryRow {
  key: string;
  label: string;
  description: string;
  amount: number;
}

function History({ title, rows }: { title: string; rows: HistoryRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="mt-6">
      <h3 className="section-title mb-2">{title}</h3>
      <ul>
        {rows.map(({ key, label, description, amount }) => (
          <li key={key} className="flex min-h-[42px] items-center justify-between gap-3 border-t">
            <span>
              {label}
              <span className="ml-2 text-xs text-muted-foreground">{description}</span>
            </span>
            <span className="font-medium"><Money value={amount} currency={false} /></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}

function Confirm({ open, onOpenChange, title, description, confirmLabel, destructive, onConfirm }: ConfirmProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className={cn(destructive && "bg-destructive text-destructive-foreground hover:bg-destructive/90")}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const footerButton = "min-h-11 px-3.5 text-[13px] md:min-h-9";

/** Envia uma ação e avisa o resultado. Devolve true quando deu certo. */
function useAction(onChanged: () => void) {
  const { toast } = useToast();
  const [isSending, setIsSending] = useState(false);

  async function send(url: string, init: RequestInit, success: string): Promise<boolean> {
    setIsSending(true);
    try {
      const response = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Não foi possível concluir. Tente de novo.");
      }
      toast({ title: success });
      onChanged();
      return true;
    } catch (error) {
      toast({
        title: "Nada foi alterado",
        description: error instanceof Error ? error.message : "Tente de novo.",
        variant: "destructive",
      });
      return false;
    } finally {
      setIsSending(false);
    }
  }

  return { isSending, send };
}

type RecurringRecord = RecurringExpense & { transactions: Transaction[] };

function RecurringDetail({
  item,
  data,
  today,
  canEdit,
  onSelect,
  onChanged,
}: CommitmentDetailProps & { item: RecurringCommitment }) {
  const [record, setRecord] = useState<RecurringRecord | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [launchAmount, setLaunchAmount] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const { isSending, send } = useAction(onChanged);

  const load = useCallback(async () => {
    setHasFailed(false);
    try {
      const response = await fetch(`/api/recurring/${item.id}`);
      if (!response.ok) throw new Error();
      setRecord(await response.json());
    } catch {
      setHasFailed(true);
    }
  }, [item.id]);

  useEffect(() => {
    load();
  }, [load]);

  const increase = increaseFor(data, item.id);
  const duplicate = duplicateFor(data, item.id);
  const others = data.subscriptions.filter(
    ({ id }) => id !== item.id && duplicate?.recurringIds.includes(id)
  );

  const charges = (record?.transactions ?? [])
    .filter(({ deletedAt }) => !deletedAt)
    .map(({ id, date, amount }) => ({ id, date: toLocalDateString(new Date(date)), amount: Math.abs(amount) }))
    .filter(({ date }) => date <= today || date.startsWith(data.currentMonth));
  // A cobrança pode ter sido reconhecida pela descrição, sem estar ligada ao cadastro.
  if (record && item.lastChargeDate && !charges.some(({ date }) => date >= item.lastChargeDate! && date <= today)) {
    charges.push({ id: "recognized", date: item.lastChargeDate, amount: item.monthlyAmount });
  }
  charges.sort((a, b) => b.date.localeCompare(a.date));

  const month = monthName(parseMonth(data.currentMonth));
  const review = data.forecast?.reviews.find(({ recurringId }) => recurringId === item.id);
  const isPending =
    !review &&
    item.nextChargeDate.startsWith(data.currentMonth) &&
    !item.lastChargeDate?.startsWith(data.currentMonth) &&
    !charges.some(({ date }) => date.startsWith(data.currentMonth));
  const isOverdue = isPending && item.nextChargeDate < today;

  async function launch() {
    const { month, year } = parseMonth(data.currentMonth);
    const done = await send(
      `/api/recurring/${item.id}/generate`,
      { method: "POST", body: JSON.stringify({ month, year, amount: Number(launchAmount) }) },
      "Cobrança lançada"
    );
    if (done) {
      setLaunchAmount(null);
      load();
    }
  }

  async function deactivate() {
    if (!record) return;
    const { description, defaultAmount, dayOfMonth, type, origin, categoryId, autoGenerate } = record;
    const done = await send(
      `/api/recurring/${item.id}`,
      {
        method: "PUT",
        body: JSON.stringify({
          description, defaultAmount, dayOfMonth, type, origin, categoryId, autoGenerate, isActive: false,
        }),
      },
      "Compromisso desativado"
    );
    if (done) onSelect(null);
  }

  return (
    <DetailPanel
      className="text-[15px] md:text-sm"
      open
      onOpenChange={(open) => !open && onSelect(null)}
      title={merchantLabel(item.description)}
      description={item.classification.kind === "subscription" ? "Assinatura" : "Conta fixa"}
      footer={
        canEdit && !review && (
          <div className="flex flex-wrap items-center gap-2">
            {isPending && record?.autoGenerate && launchAmount === null && (
              <Button
                variant="outline"
                className={footerButton}
                onClick={() => setLaunchAmount(item.monthlyAmount.toFixed(2))}
              >
                Lançar em {month}
              </Button>
            )}
            <Button asChild variant="outline" className={footerButton}>
              <Link href={`/recurring?editar=${item.id}`}>Editar</Link>
            </Button>
            <Button
              variant="ghost"
              className={cn(footerButton, "ml-auto")}
              disabled={!record || isSending}
              onClick={() => setIsConfirming(true)}
            >
              Desativar
            </Button>
          </div>
        )
      }
    >
      <p>
        <Money value={item.monthlyAmount} size="detail" />
        <span className="ml-2 text-muted-foreground">por mês</span>
      </p>

      {review && (
        <p className="mt-3 text-pretty">
          <strong className="font-medium text-warning">Parece já pago.</strong>{" "}
          Há um lançamento de <Money value={review.recordedAmount} /> em {formatDate(review.recordedDate)}. {review.reason}{" "}
          Se for outra cobrança, some <Money value={review.amount} /> ao que ainda vence.
        </p>
      )}
      {isOverdue && (
        <p className="mt-3 text-pretty">
          <strong className="font-medium text-warning">Esperado, ainda não apareceu.</strong> O dia {item.dayOfMonth} já
          passou e nenhuma cobrança apareceu em {month}.
          {record && !record.autoGenerate && " Ela entra quando a fatura do cartão for importada."}
        </p>
      )}
      {increase && (
        <p className="mt-3 text-pretty">
          <strong className={cn("font-medium", isRelevantIncrease(increase, data.currentMonth) && "text-warning")}>
            Subiu R$ {formatAmount(increase.monthlyDifference)}
          </strong>{" "}
          em {monthInText(increase.changedAt.slice(0, 7), data.currentMonth)}, de {formatAmount(increase.previousAmount)}{" "}
          para {formatAmount(increase.currentAmount)}. São R$ {formatAmount(increase.annualDifference)} a mais por ano.
        </p>
      )}
      {duplicate && (
        <div className="mt-3 text-pretty">
          <strong className="font-medium text-warning">Possível duplicada.</strong> Houve{" "}
          {duplicate.recurringIds.length} cobranças de {duplicate.service} em{" "}
          {monthInText(duplicate.month, data.currentMonth)}. Se só uma for necessária, você economiza R 
          {formatAmount(duplicate.possibleMonthlySaving)} por mês.
          {others.map((other) => (
            <Button
              key={other.id}
              variant="link"
              className="block h-11 max-w-full truncate p-0 md:h-8"
              onClick={() => onSelect({ type: "recurring", item: other })}
            >
              Ver a outra, de {formatAmount(other.monthlyAmount)}
            </Button>
          ))}
        </div>
      )}
      {launchAmount !== null && (
        <form
          className="mt-4 rounded-md bg-muted p-3"
          onSubmit={(event) => {
            event.preventDefault();
            launch();
          }}
        >
          <Label htmlFor="launch-amount">Valor cobrado em {month}</Label>
          <CurrencyInput id="launch-amount" autoFocus className="mt-2" value={launchAmount} onChange={setLaunchAmount} />
          <div className="mt-3 flex gap-2">
            <Button type="submit" className={footerButton} disabled={isSending || !Number(launchAmount)}>
              {isSending ? "Lançando..." : "Lançar"}
            </Button>
            <Button type="button" variant="outline" className={footerButton} onClick={() => setLaunchAmount(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}

      <Facts
        rows={[
          ["Próxima cobrança", formatDate(item.nextChargeDate)],
          ["Última cobrança", item.lastChargeDate ? formatDate(item.lastChargeDate) : "Nenhuma em 12 meses"],
          ["Por ano", <Money key="annual" value={item.annualAmount} />],
          ["Conta", item.origin],
          ["Categoria", item.categoryName ?? "Sem categoria"],
          ...originalRow(item.description),
        ]}
      />
      <p className="mt-3 text-pretty text-xs text-muted-foreground">{item.classification.message}</p>

      {hasFailed ? (
        <div className="mt-6" role="alert">
          <p>Não foi possível carregar as cobranças.</p>
          <Button variant="outline" className={cn(footerButton, "mt-3")} onClick={load}>Tentar de novo</Button>
        </div>
      ) : !record ? (
        <p className="mt-6 text-muted-foreground" role="status">Carregando cobranças...</p>
      ) : charges.length === 0 ? (
        <p className="mt-6 text-muted-foreground">Nenhuma cobrança registrada ainda.</p>
      ) : (
        <History
          title="Cobranças"
          rows={charges.slice(0, 13).map(({ id, date, amount }) => ({
            key: id,
            label: formatDate(date),
            description: date > today ? "a vencer" : "",
            amount,
          }))}
        />
      )}

      <Confirm
        open={isConfirming}
        onOpenChange={setIsConfirming}
        title={`Desativar ${item.description}?`}
        description="Ele sai dos compromissos e não gera novas cobranças. As cobranças já registradas continuam. Isso não cancela o serviço com a empresa. Para reativar, use Gerenciar."
        confirmLabel="Desativar"
        onConfirm={deactivate}
      />
    </DetailPanel>
  );
}

const PARCEL_STATUS = { charged: "registrada", recorded: "confirmada", projected: "prevista" };

function InstallmentDetail({
  item,
  data,
  canEdit,
  onSelect,
  onChanged,
}: CommitmentDetailProps & { item: InstallmentCommitment }) {
  const [confirming, setConfirming] = useState<"cancel" | "delete" | null>(null);
  const { isSending, send } = useAction(onChanged);
  const isGroup = item.source === "group";
  const open = item.parcels.filter(({ status }) => status !== "charged");
  const paid = item.parcels.filter(({ status }) => status === "charged").reverse();
  // O cancelamento apaga parcelas gravadas. Sem nenhuma, a rota não muda nada.
  const canCancel = isGroup ? open.some(({ status }) => status === "recorded") : open.length > 0;

  async function run(action: "cancel" | "delete") {
    const done =
      action === "cancel"
        ? await send(`/api/installments/${item.id}/cancel`, { method: "POST" }, "Parcelas futuras canceladas")
        : await send(`/api/installments?id=${item.id}`, { method: "DELETE" }, "Parcelamento excluído");
    if (done) onSelect(null);
  }

  const history = (list: typeof item.parcels): HistoryRow[] =>
    list.map(({ number, date, amount, status }) => ({
      key: String(number),
      label: formatDate(date),
      description: `${number} de ${item.totalInstallments}, ${PARCEL_STATUS[status]}`,
      amount,
    }));

  return (
    <DetailPanel
      className="text-[15px] md:text-sm"
      open
      onOpenChange={(isOpen) => !isOpen && onSelect(null)}
      title={merchantLabel(item.description)}
      description="Compra parcelada"
      footer={
        canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {!isGroup && (
              <Button asChild variant="outline" className={footerButton}>
                <Link href={`/installments?editar=${item.id}`}>Corrigir parcelas</Link>
              </Button>
            )}
            {canCancel &&
              (isGroup ? (
                <Button
                  variant="outline"
                  className={footerButton}
                  disabled={isSending}
                  onClick={() => setConfirming("cancel")}
                >
                  Cancelar futuras
                </Button>
              ) : (
                <Button asChild variant="outline" className={footerButton}>
                  <Link href={`/installments?cancelar=${item.id}`}>Cancelar futuras</Link>
                </Button>
              ))}
            {isGroup && (
              <Button
                variant="ghost"
                className={cn(footerButton, "ml-auto text-destructive hover:text-destructive")}
                disabled={isSending}
                onClick={() => setConfirming("delete")}
              >
                Excluir
              </Button>
            )}
          </div>
        )
      }
    >
      <p>
        <Money value={item.monthlyAmount} size="detail" />
        <span className="ml-2 text-muted-foreground">por mês</span>
      </p>
      <ComparisonBar value={item.currentInstallment} max={item.totalInstallments} className="mt-3" />
      <p className="mt-2 text-[13px] text-muted-foreground">
        {item.currentInstallment} de {item.totalInstallments} parcelas registradas
      </p>
      <Facts
        rows={[
          ["Valor previsto", <Money key="remaining" value={item.remainingAmount} />],
          ["Última parcela", formatDate(item.endDate)],
          [
            `Libera a partir de ${monthInText(toMonthKey(shiftMonth(parseMonth(item.endMonth), 1)), data.currentMonth)}`,
            <Money key="released" value={item.monthlyAmount} />,
          ],
          ["Conta", item.origin],
          ["Categoria", item.categoryName ?? "Sem categoria"],
          ...originalRow(item.description),
        ]}
      />
      <History title="A vencer" rows={history(open)} />
      <History title="Registradas" rows={history(paid)} />

      <Confirm
        open={confirming === "cancel"}
        onOpenChange={() => setConfirming(null)}
        title="Cancelar parcelas futuras?"
        description={`As parcelas de ${item.description} que ainda não venceram saem do app. As já registradas continuam no histórico. Isso não cancela a compra na loja nem no cartão.`}
        confirmLabel="Cancelar parcelas"
        destructive
        onConfirm={() => run("cancel")}
      />
      <Confirm
        open={confirming === "delete"}
        onOpenChange={() => setConfirming(null)}
        title="Excluir parcelamento?"
        description={`Todas as parcelas de ${item.description} serão excluídas, inclusive as já registradas. Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        destructive
        onConfirm={() => run("delete")}
      />
    </DetailPanel>
  );
}

const UNLINKED_KIND = { fixed: "Conta fixa", subscription: "Assinatura", installment: "Parcela" };

function UnlinkedDetail({ item, onSelect }: CommitmentDetailProps & { item: UnlinkedCharge }) {
  const { month, year } = parseMonth(item.month);
  const filter = item.kind === "installment" ? "isInstallment=true" : "isFixed=true";
  return (
    <DetailPanel
      className="text-[15px] md:text-sm"
      open
      onOpenChange={(open) => !open && onSelect(null)}
      title={merchantLabel(item.description)}
      description={joinText(UNLINKED_KIND[item.kind], "sem cadastro")}
      footer={
        <Button asChild variant="outline" className={footerButton}>
          <Link href={`/transactions?month=${month}&year=${year}&${filter}`}>Ver em Transações</Link>
        </Button>
      }
    >
      <Money value={item.amount} size="detail" />
      <Facts rows={[["Data", formatDate(item.date)], ...originalRow(item.description)]} />
      <p className="mt-4 text-pretty text-muted-foreground">
        {item.kind === "installment"
          ? "Este lançamento está marcado como parcela, mas o app não sabe quantas faltam. Por isso ele conta só neste mês."
          : "Este lançamento está marcado como fixo, mas não tem um cadastro que se repita. Por isso ele conta só neste mês. Para contar nos próximos, cadastre a conta em Gerenciar."}
      </p>
    </DetailPanel>
  );
}
