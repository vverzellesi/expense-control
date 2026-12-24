"use client";

import type { ReactNode } from "react";
import { CategoryIcon, DetailPanel, List, ListRow, Money } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn, parseDateLocal } from "@/lib/utils";
import type { Category, Transaction } from "@/types";
import { awaitsBankName, canCategorize, dayOf, displayName, installmentLabel, isInstallment, needsReview, parseTags, totalsOf } from "./ledger";

const KIND = { EXPENSE: "Saída", INCOME: "Entrada", TRANSFER: "Transferência" } as const;
const SIMILAR_LIMIT = 8;

const shortDate = (transaction: Transaction) =>
  parseDateLocal(dayOf(transaction))
    .toLocaleDateString("pt-BR", { day: "numeric", month: "short" })
    .replace(" de ", " ")
    .replace(".", "");

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[42px] items-center justify-between gap-4 border-t py-1 last:border-b">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{children}</dd>
    </div>
  );
}

interface TransactionPanelProps {
  /** Null fecha o painel. */
  transaction: Transaction | null;
  /** Mesmo estabelecimento, entre os lançamentos da lista. */
  similar: Transaction[];
  categories: Category[];
  canEdit: boolean;
  onClose: () => void;
  onOpen: (id: string) => void;
  onChooseCategory: (transaction: Transaction, category: Category) => void;
  onFilterTag: (tag: string) => void;
  onEdit: () => void;
  onMakeRecurring: () => void;
  onDelete: () => void;
}

export function TransactionPanel({ transaction, similar, ...props }: TransactionPanelProps) {
  if (!transaction) return null;
  return <OpenPanel transaction={transaction} similar={similar} {...props} />;
}

function OpenPanel({
  transaction,
  similar,
  categories,
  canEdit,
  onClose,
  onOpen,
  onChooseCategory,
  onFilterTag,
  onEdit,
  onMakeRecurring,
  onDelete,
}: TransactionPanelProps & { transaction: Transaction }) {
  const { type } = transaction;
  const installment = installmentLabel(transaction);
  const tags = parseTags(transaction.tags);
  const canRepeat = !transaction.recurringExpenseId && !isInstallment(transaction);
  const similarTotals = totalsOf(similar);
  const footerButton = "h-11 px-3.5 text-[13px] md:h-9";

  return (
    <DetailPanel
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={KIND[type]}
      // O número é o destaque do painel, então o título fica como apoio.
      className="[&_h2]:text-[13px] [&_h2]:font-medium [&_h2]:leading-6 [&_h2]:tracking-normal [&_h2]:text-muted-foreground"
      footer={
        canEdit && (
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onEdit} className={footerButton}>Editar</Button>
            {canRepeat && (
              <Button variant="outline" onClick={onMakeRecurring} className={footerButton}>Tornar recorrente</Button>
            )}
            <Button
              variant="ghost"
              onClick={onDelete}
              className={cn(footerButton, "ml-auto text-destructive hover:bg-destructive-soft hover:text-destructive")}
            >
              Excluir
            </Button>
          </div>
        )
      }
    >
      <Money
        size="detail"
        value={Math.abs(transaction.amount)}
        sign={type === "INCOME" ? "always" : "never"}
        className={cn("block", type === "TRANSFER" && "text-muted-foreground")}
      />
      <p className="mt-0.5 break-words text-[15px] font-medium leading-5">{displayName(transaction)}</p>
      {displayName(transaction) !== transaction.description && (
        <p className="mt-0.5 break-words text-[13px] leading-[18px] text-muted-foreground">
          <span className="sr-only">Descrição do banco: </span>
          {transaction.description}
        </p>
      )}

      <dl className="mb-6 mt-4 text-sm">
        <Fact label="Data">
          {parseDateLocal(dayOf(transaction)).toLocaleDateString("pt-BR", {
            weekday: "long",
            day: "numeric",
            month: "long",
            ...(dayOf(transaction).slice(0, 4) !== String(new Date().getFullYear()) && { year: "numeric" }),
          })}
        </Fact>
        <Fact label="Conta">{transaction.origin}</Fact>
        {awaitsBankName(transaction) ? (
          <Fact label="Categoria">
            <span className="text-muted-foreground">Pendente do banco</span>
          </Fact>
        ) : canCategorize(transaction) && (
          <Fact label="Categoria">
            {canEdit ? (
              <Select
                value={transaction.categoryId ?? ""}
                onValueChange={(id) => {
                  const category = categories.find((item) => item.id === id);
                  if (category) onChooseCategory(transaction, category);
                }}
              >
                <SelectTrigger
                  aria-label="Categoria"
                  className={cn(
                    "h-11 w-auto max-w-full gap-1.5 border-0 bg-transparent px-0 py-0 font-medium md:h-9",
                    needsReview(transaction) && "text-warning"
                  )}
                >
                  <SelectValue placeholder="Escolher categoria" />
                </SelectTrigger>
                <SelectContent align="end">
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      <span className="flex items-center gap-2">
                        <CategoryIcon name={category.name} icon={category.icon} />
                        {category.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              transaction.category?.name ?? "Sem categoria"
            )}
          </Fact>
        )}
        {transaction.categoryTag && <Fact label="Subcategoria">{transaction.categoryTag.name}</Fact>}
        {installment && <Fact label="Parcela">{installment}</Fact>}
        {(transaction.recurringExpenseId || transaction.isFixed) && (
          <Fact label="Repetição">{transaction.recurringExpenseId ? "Recorrente" : "Fixa"}</Fact>
        )}
        {transaction.isPrivate && <Fact label="Visibilidade">Só para você</Fact>}
        {tags.length > 0 && (
          <Fact label="Tags">
            <span className="flex flex-wrap justify-end gap-x-3">
              {tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-label={"Filtrar pela tag " + tag}
                  onClick={() => onFilterTag(tag)}
                  className="min-h-11 rounded-sm underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8"
                >
                  #{tag}
                </button>
              ))}
            </span>
          </Fact>
        )}
      </dl>

      {similar.length > 0 && (
        <section>
          <div className="flex h-9 items-center justify-between">
            <h3 className="section-title">Outros nesta lista</h3>
            {type !== "TRANSFER" && (
              <Money
                value={type === "INCOME" ? similarTotals.income : similarTotals.expense}
                currency={false}
                className="text-[13px] text-muted-foreground"
              />
            )}
          </div>
          <List>
            {similar.slice(0, SIMILAR_LIMIT).map((item) => (
              <ListRow
                key={item.id}
                title={shortDate(item)}
                value={<Money value={Math.abs(item.amount)} currency={false} sign={type === "INCOME" ? "always" : "never"} />}
                onClick={() => onOpen(item.id)}
              />
            ))}
          </List>
          {similar.length > SIMILAR_LIMIT && (
            <p className="border-t pt-3 text-[13px] text-muted-foreground">e mais {similar.length - SIMILAR_LIMIT}</p>
          )}
        </section>
      )}
    </DetailPanel>
  );
}
