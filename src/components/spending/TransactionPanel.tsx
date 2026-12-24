"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { CategoryIcon, DetailPanel, List, ListRow, Money } from "@/components/common";
import { Button } from "@/components/ui/button";
import { UNCATEGORIZED_NAME } from "@/lib/constants";
import { merchantLabel } from "@/lib/merchant-display";
import { toLocalDateString } from "@/lib/utils";
import type { Transaction } from "@/types";
import { fullDate, itemKind, shortDate, type SpendingItem } from "./explore-data";

interface TransactionPanelProps {
  transactionId: string | null;
  /** Muda depois de uma correção, para buscar de novo. */
  version: number;
  items: SpendingItem[];
  monthLabel: string;
  /** null quando o painel já está no detalhe do estabelecimento. */
  merchantHref: ((merchant: string) => string) | null;
  canEdit: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
  onCorrect: (transaction: Transaction, item: SpendingItem | undefined) => void;
}

type Loaded = { id: string; transaction: Transaction | null };

function tagsOf({ tags }: Transaction): string[] {
  try {
    const parsed = JSON.parse(tags ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function installmentOf({ isInstallment, currentInstallment, totalInstallments, installment }: Transaction) {
  const total = totalInstallments ?? installment?.totalInstallments;
  return isInstallment && currentInstallment ? `${currentInstallment}${total ? ` de ${total}` : ""}` : null;
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[42px] items-center justify-between gap-4 border-t py-2">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{children}</dd>
    </div>
  );
}

export function TransactionPanel({
  transactionId,
  version,
  items,
  monthLabel,
  merchantHref,
  canEdit,
  onOpen,
  onClose,
  onCorrect,
}: TransactionPanelProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!transactionId) return;
    const controller = new AbortController();
    fetch(`/api/transactions/${transactionId}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Lançamento respondeu ${response.status}`);
        return response.json();
      })
      .then((transaction: Transaction) => setLoaded({ id: transactionId, transaction }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Error fetching transaction:", error);
        setLoaded({ id: transactionId, transaction: null });
      });
    return () => controller.abort();
  }, [transactionId, version, attempt]);

  const current = loaded?.id === transactionId ? loaded : null;
  const transaction = current?.transaction ?? null;
  const item = items.find(({ id }) => id === transactionId);
  const merchant = item?.purchase.merchant;
  const others = merchant ? items.filter(({ id, purchase }) => id !== transactionId && purchase.merchant === merchant) : [];
  const kind = item?.purchase.kind === "refund" ? "Estorno" : transaction?.type === "INCOME" ? "Entrada" : "Saída";
  const name = item?.purchase.merchantName ?? merchantLabel(transaction?.description ?? "");
  const installment = transaction && installmentOf(transaction);
  const tags = transaction ? tagsOf(transaction) : [];

  return (
    <DetailPanel
      open={transactionId !== null}
      onOpenChange={(open) => !open && onClose()}
      title={transaction ? kind : "Lançamento"}
      footer={
        transaction && canEdit ? (
          <Button variant="outline" className="min-h-11 w-full md:min-h-9" onClick={() => onCorrect(transaction, item)}>
            {transaction.categoryId ? "Corrigir categoria" : "Escolher categoria"}
          </Button>
        ) : undefined
      }
      className="text-sm"
    >
      {!current && (
        <p role="status" className="py-3 text-muted-foreground">
          Carregando lançamento...
        </p>
      )}
      {current && !transaction && (
        <div role="alert" className="py-3">
          <p className="font-medium">Não foi possível abrir este lançamento.</p>
          <p className="mt-1 text-muted-foreground">Ele pode ter sido excluído ou estar em outro espaço.</p>
          <Button
            variant="outline"
            className="mt-3 min-h-11 md:min-h-9"
            onClick={() => {
              setLoaded(null);
              setAttempt((value) => value + 1);
            }}
          >
            Tentar de novo
          </Button>
        </div>
      )}
      {transaction && (
        <>
          <Money value={item?.amount ?? Math.abs(transaction.amount)} size="detail" />
          <p className="mb-4 mt-1 text-[15px] font-medium">
            {merchant && merchantHref ? (
              <Link
                href={merchantHref(merchant)}
                className="inline-flex max-w-full items-center gap-1 rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 break-words">{name}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            ) : (
              <span className="break-words">{name}</span>
            )}
          </p>
          <dl className="border-b">
            <Detail label="Data">{fullDate(item?.date ?? toLocalDateString(new Date(transaction.date)))}</Detail>
            <Detail label="Conta">{transaction.origin}</Detail>
            <Detail label="Categoria">
              <span className="inline-flex items-center gap-2">
                <CategoryIcon name={transaction.category?.name} icon={transaction.category?.icon} />
                {transaction.category?.name ?? <span className="text-warning">{UNCATEGORIZED_NAME}</span>}
              </span>
            </Detail>
            {installment && <Detail label="Parcela">{installment}</Detail>}
            {item && Math.abs(item.amount) !== item.recordedAmount && (
              <Detail label="Valor na conta">
                <Money value={item.recordedAmount} />
              </Detail>
            )}
            {transaction.description.toLowerCase() !== name.toLowerCase() && (
              <Detail label="Descrição">{transaction.description}</Detail>
            )}
            {tags.length > 0 && <Detail label="Tags">{tags.join(", ")}</Detail>}
          </dl>
          {others.length > 0 && (
            <section className="mt-7">
              <div className="mb-1.5 flex h-7 items-center justify-between gap-4">
                <h3 className="section-title">Outros em {monthLabel}</h3>
                <Money
                  value={others.reduce((sum, { amount }) => sum + amount, 0)}
                  currency={false}
                  className="text-muted-foreground"
                />
              </div>
              <List>
                {others.slice(0, 4).map((other) => (
                  <ListRow
                    key={other.id}
                    title={shortDate(other.date)}
                    description={itemKind(other)}
                    value={<Money value={other.amount} currency={false} />}
                    onClick={() => onOpen(other.id)}
                  />
                ))}
              </List>
            </section>
          )}
        </>
      )}
    </DetailPanel>
  );
}
