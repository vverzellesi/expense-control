"use client";

import { memo, useMemo, type CSSProperties, type KeyboardEvent } from "react";
import { ArrowDownLeft, ArrowLeftRight } from "lucide-react";
import { CategoryIcon, Money } from "@/components/common";
import { UNCATEGORIZED_NAME } from "@/lib/constants";
import { cn, formatCurrency } from "@/lib/utils";
import type { Category, Transaction } from "@/types";
import {
  awaitsBankName,
  canCategorize,
  displayName,
  groupByDay,
  groupByMonth,
  installmentLabel,
  needsReview,
  type DayGroup,
} from "./ledger";

const ICON = "h-[17px] w-[17px] shrink-0 text-muted-foreground";

export function TransactionIcon({ transaction }: { transaction: Transaction }) {
  if (transaction.type === "INCOME") return <ArrowDownLeft className={ICON} strokeWidth={1.75} aria-hidden="true" />;
  if (transaction.type === "TRANSFER") return <ArrowLeftRight className={ICON} strokeWidth={1.75} aria-hidden="true" />;
  return <CategoryIcon name={transaction.category?.name} icon={transaction.category?.icon} />;
}

export function TransactionValue({ transaction, className }: { transaction: Transaction; className?: string }) {
  const { type, amount } = transaction;
  return (
    <Money
      value={Math.abs(amount)}
      currency={false}
      sign={type === "INCOME" ? "always" : "never"}
      className={cn(
        "text-[15px] font-medium leading-5 lg:text-sm",
        type === "INCOME" && "text-positive [&>span]:text-positive",
        type === "TRANSFER" && "font-normal text-muted-foreground",
        className
      )}
    />
  );
}

export interface RowActions {
  onOpen: (id: string) => void;
  /** Abre a lista completa de categorias ao lado do botão. */
  onPick: (id: string, anchor: HTMLElement) => void;
  onChoose: (id: string, category: Category) => void;
}

interface TransactionListProps extends RowActions {
  transactions: Transaction[];
  today: Date;
  /** Escreve o mês em cada dia, para intervalos com mais de um mês. */
  withMonth: boolean;
  /** Separa a lista por mês, com o total de cada um. Usado na busca no histórico. */
  byMonth?: boolean;
  canEdit: boolean;
  /** Na revisão, cada linha traz as categorias mais prováveis. */
  suggest?: (transaction: Transaction) => Category[];
}

/** Setas mudam de lançamento. Na revisão, 1 a 5 escolhem a categoria da linha. */
function handleListKeyDown(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const row = (event.target as HTMLElement).closest<HTMLElement>("[data-transaction]");
  if (!row) return;

  if (/^[1-9]$/.test(event.key)) {
    const choice = row.querySelectorAll<HTMLElement>("[data-choice]")[Number(event.key) - 1];
    if (choice) {
      event.preventDefault();
      choice.click();
    }
    return;
  }

  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (!step) return;
  const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-transaction]"));
  const next = rows[rows.indexOf(row) + step];
  if (next) {
    event.preventDefault();
    focusRow(next);
  }
}

export function focusRow(row: Element | null | undefined) {
  const target = row?.querySelector<HTMLElement>("[data-choice]") ?? row?.querySelector<HTMLElement>("[data-open]");
  target?.focus();
}

/** Âncora de cada mês na busca no histórico, para as barras levarem até ele. */
export const monthAnchor = (key: string) => "mes-" + key;

export function TransactionList({ transactions, today, withMonth, byMonth = false, canEdit, suggest, ...actions }: TransactionListProps) {
  const days = useMemo(
    () => (byMonth ? [] : groupByDay(transactions, today, withMonth)),
    [byMonth, transactions, today, withMonth]
  );
  const months = useMemo(() => (byMonth ? groupByMonth(transactions, today) : []), [byMonth, transactions, today]);
  const day = (group: DayGroup, Heading: "h2" | "h3") => (
    <DaySection key={group.day} group={group} heading={Heading} canEdit={canEdit} suggest={suggest} actions={actions} />
  );

  return (
    <div onKeyDown={handleListKeyDown}>
      {byMonth
        ? months.map((month) => (
            <section key={month.key} id={monthAnchor(month.key)} aria-label={month.label} className="scroll-mt-16 pb-4">
              <h2 className="flex h-11 items-end justify-between gap-3 pb-2 text-sm font-medium">
                <span className="truncate">{month.label}</span>
                {month.expense > 0 && <Money value={month.expense} currency={false} />}
              </h2>
              {month.days.map((group) => day(group, "h3"))}
            </section>
          ))
        : days.map((group) => day(group, "h2"))}
    </div>
  );
}

interface DaySectionProps {
  group: DayGroup;
  heading: "h2" | "h3";
  canEdit: boolean;
  suggest?: (transaction: Transaction) => Category[];
  actions: RowActions;
}

function DaySection({ group, heading: Heading, canEdit, suggest, actions }: DaySectionProps) {
  return (
    <section
      aria-label={group.label}
      style={{ "--rows": group.transactions.length } as CSSProperties}
      // Dias fora da tela não são desenhados. A altura estimada mantém a rolagem estável.
      className={cn(
        "-mx-2.5 px-2.5 pb-3 [content-visibility:auto]",
        suggest
          ? "[contain-intrinsic-size:auto_calc(var(--rows)*158px_+_48px)] xl:[contain-intrinsic-size:auto_calc(var(--rows)*56px_+_48px)]"
          : "[contain-intrinsic-size:auto_calc(var(--rows)*60px_+_48px)] lg:[contain-intrinsic-size:auto_calc(var(--rows)*42px_+_48px)]"
      )}
    >
      <Heading className="sticky top-14 z-20 flex h-9 items-center justify-between gap-3 bg-background text-[13px] font-medium text-muted-foreground md:static">
        <span className="truncate">{group.label}</span>
        {group.expense > 0 && <Money value={group.expense} currency={false} />}
      </Heading>
      <ul>
        {group.transactions.map((transaction) =>
          suggest && canEdit && canCategorize(transaction) && !awaitsBankName(transaction) ? (
            <ReviewRow key={transaction.id} transaction={transaction} suggestions={suggest(transaction)} {...actions} />
          ) : (
            <Row key={transaction.id} transaction={transaction} canEdit={canEdit} {...actions} />
          )
        )}
      </ul>
    </section>
  );
}

/** O botão cobre a linha inteira por baixo dos outros controles. */
function OpenButton({ transaction, onOpen, className }: Pick<RowActions, "onOpen"> & { transaction: Transaction; className?: string }) {
  const name = displayName(transaction);
  const installment = installmentLabel(transaction);
  const sign = transaction.type === "INCOME" ? "+" : "";
  return (
    <button
      type="button"
      data-open=""
      title={name}
      aria-label={[
        name,
        installment && "parcela " + installment,
        transaction.type === "TRANSFER"
          ? "transferência"
          : awaitsBankName(transaction)
            ? "categoria pendente do banco"
            : transaction.category?.name ?? UNCATEGORIZED_NAME,
        transaction.origin,
        sign + formatCurrency(Math.abs(transaction.amount)),
      ].filter(Boolean).join(", ")}
      onClick={() => onOpen(transaction.id)}
      className={cn(
        "flex min-w-0 scroll-mb-28 scroll-mt-28 items-baseline gap-2 text-left text-[15px] leading-5 focus-visible:outline-none after:absolute after:-inset-x-1 after:inset-y-0 after:rounded-sm after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring lg:text-sm",
        className
      )}
    >
      <span className="truncate font-medium">{name}</span>
      {installment && <span className="shrink-0 text-[13px] text-muted-foreground">{installment}</span>}
    </button>
  );
}

interface RowProps extends RowActions {
  transaction: Transaction;
  canEdit: boolean;
}

const Row = memo(function Row({ transaction, canEdit, onOpen, onPick }: RowProps) {
  const pendingName = awaitsBankName(transaction);
  const uncategorized = canCategorize(transaction) && !transaction.categoryId && !pendingName;
  const review = needsReview(transaction);
  const categoryClass = "col-start-2 row-start-2 text-xs leading-[18px] lg:col-start-3 lg:row-start-1 lg:text-[13px]";
  return (
    <li
      data-transaction={transaction.id}
      className="row-interactive relative grid min-h-[60px] rounded-none grid-cols-[30px_minmax(0,1fr)_auto_auto] content-center items-center gap-x-1 gap-y-0.5 border-t lg:h-[42px] lg:min-h-0 lg:grid-cols-[28px_minmax(0,1fr)_140px_140px_104px] lg:gap-y-0 xl:grid-cols-[28px_minmax(0,1fr)_180px_180px_110px]"
    >
      <TransactionIcon transaction={transaction} />
      <OpenButton transaction={transaction} onOpen={onOpen} className="col-start-2 col-end-4 row-start-1 mr-2 lg:col-end-3" />
      {uncategorized && canEdit ? (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={"Escolher categoria de " + displayName(transaction)}
          onClick={(event) => onPick(transaction.id, event.currentTarget)}
          className={cn(
            categoryClass,
            "relative z-10 justify-self-start rounded-sm font-medium before:absolute before:-inset-x-2 before:-bottom-3 before:-top-3.5 before:content-[''] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            review ? "text-warning" : "text-muted-foreground"
          )}
        >
          Escolher categoria
        </button>
      ) : (
        <span className={cn(categoryClass, "truncate text-muted-foreground")}>
          {transaction.type === "TRANSFER"
            ? "Transferência"
            : pendingName
              ? "Pendente do banco"
              : transaction.category?.name ?? UNCATEGORIZED_NAME}
        </span>
      )}
      <span className="col-start-3 col-end-5 row-start-2 max-w-[40vw] justify-self-end truncate text-xs leading-[18px] text-muted-foreground lg:col-start-4 lg:row-start-1 lg:max-w-full lg:justify-self-start lg:text-[13px]">
        {transaction.origin}
      </span>
      <TransactionValue
        transaction={transaction}
        className="col-start-4 row-start-1 justify-self-end lg:col-start-5"
      />
    </li>
  );
});

const CHOICE =
  "h-11 max-w-[150px] truncate rounded-md border px-3 text-[13px] font-medium transition-colors scroll-mb-28 scroll-mt-28 hover:border-foreground/40 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:px-2.5";

function ReviewRow({ transaction, suggestions, onOpen, onPick, onChoose }: RowActions & { transaction: Transaction; suggestions: Category[] }) {
  const name = displayName(transaction);
  return (
    <li
      data-transaction={transaction.id}
      className="row-interactive relative grid rounded-none grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-x-1 gap-y-0.5 border-t py-3 xl:min-h-14 xl:grid-cols-[28px_minmax(0,1fr)_auto_110px] xl:gap-y-0 xl:py-1.5"
    >
      <TransactionIcon transaction={transaction} />
      <OpenButton transaction={transaction} onOpen={onOpen} className="col-start-2 row-start-1 mr-2" />
      <TransactionValue transaction={transaction} className="col-start-3 row-start-1 justify-self-end xl:col-start-4 xl:row-end-3" />
      <span className="col-start-2 col-end-4 row-start-2 truncate text-xs leading-4 text-muted-foreground xl:col-end-3">
        {transaction.origin}
      </span>
      <div
        role="group"
        aria-label={"Categoria de " + name}
        className="relative z-10 col-start-2 col-end-4 row-start-3 mt-2 flex flex-wrap gap-1.5 justify-self-start xl:col-start-3 xl:row-start-1 xl:row-end-3 xl:mt-0 xl:flex-nowrap"
      >
        {suggestions.map((category, index) => (
          <button
            key={category.id}
            type="button"
            data-choice=""
            onClick={() => onChoose(transaction.id, category)}
            // No celular são quatro, para caber em duas linhas.
            className={cn(CHOICE, index === 4 && "max-md:hidden")}
          >
            {category.name}
          </button>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={"Outra categoria para " + name}
          onClick={(event) => onPick(transaction.id, event.currentTarget)}
          className={cn(CHOICE, "text-muted-foreground")}
        >
          Outra
        </button>
      </div>
    </li>
  );
}
