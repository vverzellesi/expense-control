import { useState } from "react";
import { formatCurrency } from "@/lib/utils";
import { ChevronRight } from "lucide-react";
import { EmptyState, Money, monthName } from "@/components/common";
import type { CommitmentsResponse, InstallmentCommitment } from "@/lib/commitments/types";
import { merchantLabel } from "@/lib/merchant-display";
import { CommitmentRow, GroupHeader } from "./CommitmentRow";
import {
  alertFor,
  duplicateFor,
  EXPECTED_LABEL,
  formatAmount,
  groupByDue,
  increaseFor,
  monthAdjustment,
  monthInText,
  monthTotals,
  parseMonth,
  remainingFrom,
  shortDate,
  sumAmounts,
  type CommitmentKind,
  type CommitmentSource,
  type MonthItem,
  type Note,
} from "./month-view";

export type CommitmentView = "todos" | "fixas" | "assinaturas" | "parcelas";

export const VIEWS: readonly { value: CommitmentView; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "fixas", label: "Fixas" },
  { value: "assinaturas", label: "Assinaturas" },
  { value: "parcelas", label: "Parcelas" },
];

const KIND_LABEL: Record<CommitmentKind, string> = {
  fixed: "Fixa",
  subscription: "Assinatura",
  installment: "Parcela",
};

interface CommitmentListProps {
  data: CommitmentsResponse;
  view: CommitmentView;
  month: string;
  today: string;
  items: MonthItem[];
  onSelect: (source: CommitmentSource) => void;
}

const totalOf = (items: MonthItem[]) => sumAmounts(items.map(({ amount }) => amount));

export function CommitmentList(props: CommitmentListProps) {
  switch (props.view) {
    case "todos":
      return <AllList {...props} />;
    case "fixas":
      return <RecurringList {...props} kind="fixed" />;
    case "assinaturas":
      return <RecurringList key={props.month} {...props} kind="subscription" />;
    case "parcelas":
      return <InstallmentList {...props} />;
  }
}

function AllList({ data, month, today, items, onSelect }: CommitmentListProps) {
  const monthText = monthInText(month, data.currentMonth);
  const isCurrent = month === data.currentMonth;
  const totals = monthTotals(data, month);
  const adjustment = monthAdjustment(items, totals);
  const groups = groupByDue(items, today);

  if (items.length === 0 && totals.total === 0) {
    if (isCurrent && data.forecast?.reviews.length) return null;
    return <EmptyState className="border-t" title={`Nenhum compromisso em ${monthText}`} />;
  }

  const row = (item: MonthItem) => (
    <CommitmentRow
      key={item.key}
      date={shortDate(item.date)}
      title={merchantLabel(item.description)}
      description={
        item.isPaid ? describe(item) : `${describe(item)} · ${item.estimate ?? (item.confirmed ? "Confirmado" : "Previsto")}`
      }
      note={alertFor(item, data, today)}
      amount={item.amount}
      onClick={() => onSelect(item.source)}
    />
  );
  const adjustmentRow = (amount: number) =>
    amount !== 0 && (
      <CommitmentRow
        title="Outras cobranças do mês"
        description="Cobrança repetida ou gravada com valor diferente"
        amount={amount}
      />
    );
  const group = (title: string, list: MonthItem[], extra = 0) =>
    (list.length > 0 || extra !== 0) && (
      <section aria-label={title}>
        <GroupHeader total={sumAmounts([totalOf(list), extra])}>{title}</GroupHeader>
        <ul>
          {list.map(row)}
          {adjustmentRow(extra)}
        </ul>
      </section>
    );

  if (!isCurrent) return <>{group(`Previsto para ${monthText}`, items, adjustment.due)}</>;

  const paidCount = groups.paid.length;
  const allRecorded = paidCount > 0 && totals.total === totals.charged && !data.forecast?.reviews.length;
  return (
    <>
      {allRecorded && <p className="border-t py-3 text-muted-foreground">Tudo o que vencia em {monthText} já foi registrado.</p>}
      {group(EXPECTED_LABEL, groups.overdue)}
      {group("Próximos 7 dias", groups.nextDays)}
      {group("Resto do mês", groups.later, adjustment.due)}
      {(paidCount > 0 || adjustment.paid !== 0) && (
        <details className="group/paid">
          <summary className="cursor-pointer list-none rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            <GroupHeader total={totals.charged} className="min-h-11 hover:text-foreground">
              Registrados, {paidCount}
              <ChevronRight
                className="h-4 w-4 transition-transform group-open/paid:rotate-90"
                aria-hidden="true"
              />
            </GroupHeader>
          </summary>
          <ul>
            {groups.paid.map(row)}
            {adjustmentRow(adjustment.paid)}
          </ul>
        </details>
      )}
    </>
  );
}

function describe(item: MonthItem): string {
  if (item.source.type === "installment") {
    return `Parcela ${item.parcelNumber} de ${item.source.item.totalInstallments}`;
  }
  return item.source.type === "unlinked" ? `${KIND_LABEL[item.kind]}, sem cadastro` : KIND_LABEL[item.kind];
}

function RecurringList({ data, kind, month, today, items, onSelect }: CommitmentListProps & { kind: "fixed" | "subscription" }) {
  const isSubscription = kind === "subscription";
  const list = isSubscription ? data.subscriptions : data.fixed;
  const totals = isSubscription ? data.totals.subscriptions : data.totals.fixed;

  // Uma linha por cadastro: se já foi cobrado e tem outra cobrança no mês, vale a primeira.
  const rows = list
    .map((recurring) => ({
      recurring,
      item: items.find(({ source }) => source.type === "recurring" && source.item.id === recurring.id),
    }))
    .sort((a, b) => (a.item?.date ?? "").localeCompare(b.item?.date ?? ""));

  const [selection, setSelection] = useState<string[] | null>(null);
  const share = data.income.monthlyAverage && !data.income.unavailableReason ? totals.incomePercentage : null;
  const eligible = isSubscription ? rows.filter(({ recurring }) =>
    !recurring.charges?.some(({ isInstallment }) => isInstallment)
  ) : [];
  const selected = eligible.filter(({ recurring }) => selection?.includes(recurring.id));
  const monthly = sumAmounts(selected.map(({ recurring }) => recurring.monthlyAmount));
  const annual = sumAmounts(selected.map(({ recurring }) => recurring.annualAmount));
  const committed = data.totals.committed.monthly;

  const noteFor = (item: MonthItem | undefined, id: string, annual: number, last: string | null): Note => {
    if (month === data.currentMonth && data.forecast?.reviews.some(({ recurringId }) => recurringId === id)) {
      return { text: "Parece já pago", tone: "warning" };
    }
    const alert = item && alertFor(item, data, today);
    if (alert) return alert;
    if (isSubscription) return { text: `${formatAmount(annual)} por ano`, tone: "muted" };
    const increase = increaseFor(data, id);
    if (increase) return { text: `Subiu ${formatAmount(increase.monthlyDifference)}`, tone: "muted" };
    if (item?.isPaid) return { text: "Registrado", tone: "muted" };
    return { text: last ? `Última em ${shortDate(last)}` : "Ainda sem cobrança", tone: "muted" };
  };

  return (
    <>
      {rows.length > 0 ? (
        <>
          {isSubscription ? (
            <div className={selection ? "sticky top-14 z-10 bg-background md:top-0" : undefined}>
              <div className="flex items-center justify-between gap-2 border-t text-[13px] text-muted-foreground">
                {selection ? (
                  <span>Nada será salvo ou cancelado.</span>
                ) : (
                  <div className="py-2 tabular-nums">
                    <p><Money value={totals.monthly} /> por mês · <Money value={totals.annual} /> por ano</p>
                    {share !== null && <p>{share.toLocaleString("pt-BR")}% da renda média</p>}
                  </div>
                )}
                {eligible.length > 0 && (
                  <button
                    type="button"
                    className="min-h-11 shrink-0 scroll-mt-28 rounded-sm font-medium text-foreground hover:underline focus-visible:outline-ring"
                    onClick={(event) => {
                      if (!selection && event.currentTarget.getBoundingClientRect().top > window.innerHeight - 320) {
                        event.currentTarget.scrollIntoView({ block: "start" });
                      }
                      setSelection(selection ? null : []);
                    }}
                  >
                    {selection ? "Sair da simulação" : "Simular corte"}
                  </button>
                )}
              </div>
              {selection && (
                <div role="status" className="pb-3 text-balance text-[13px] tabular-nums md:text-sm">
                  {selected.length ? (
                    <>
                      <p className="font-medium">Economia de {formatCurrency(monthly)} por mês e {formatCurrency(annual)} por ano</p>
                      <p className="text-[13px] text-muted-foreground">
                        O total mensal comprometido cai de {formatCurrency(committed)} para {formatCurrency(sumAmounts([committed, -monthly]))}.
                      </p>
                    </>
                  ) : "Marque as assinaturas que você cortaria."}
                </div>
              )}
            </div>
          ) : (
            <GroupHeader total={totals.monthly}>Por mês</GroupHeader>
          )}
          <ul>
            {(selection ? eligible : rows).map(({ recurring, item }) => {
              const checked = selection?.includes(recurring.id) ?? false;
              const blocked = !!selection && !checked && !!duplicateFor(data, recurring.id)?.recurringIds.some(
                (id) => selection.includes(id)
              );
              return (
                <CommitmentRow
                  key={recurring.id}
                  selection={selection ? {
                    checked,
                    disabled: blocked,
                    onChange: () => setSelection(checked ? selection.filter((id) => id !== recurring.id) : [...selection, recurring.id]),
                  } : undefined}
                  date={item && shortDate(item.date)}
                  title={merchantLabel(recurring.description)}
                  description={
                    isSubscription
                      ? `Mensal · próxima em ${shortDate(recurring.nextChargeDate)}`
                      : `Todo dia ${recurring.dayOfMonth}`
                  }
                  note={blocked
                    ? { text: "Duplicada já marcada", tone: "muted" }
                    : noteFor(item, recurring.id, recurring.annualAmount, recurring.lastChargeDate)
                  }
                  amount={recurring.monthlyAmount}
                  onClick={() => onSelect({ type: "recurring", item: recurring })}
                />
              );
            })}
          </ul>
        </>
      ) : (
        <EmptyState
          className="border-t"
          title={isSubscription ? "Nenhuma assinatura cadastrada" : "Nenhuma conta fixa cadastrada"}
          description="Use Gerenciar para cadastrar ou aceitar uma sugestão a partir dos seus lançamentos."
        />
      )}
      <UnlinkedList items={items} kind={kind} month={month} onSelect={onSelect} />
    </>
  );
}

function InstallmentList({ data, month, items, onSelect }: CommitmentListProps) {
  const rows = items.filter((item) => item.kind === "installment" && item.source.type === "installment");
  const shown = new Set(rows.map(({ source }) => (source.type === "installment" ? source.item.id : "")));
  const nextParcel = ({ parcels }: InstallmentCommitment) =>
    parcels.find(({ date, amount }) => date > month && amount > 0);
  const later = data.installments.filter((item) => !shown.has(item.id) && nextParcel(item));
  const remaining = sumAmounts(data.installments.map((item) => remainingFrom(item, month)));

  const row = (item: InstallmentCommitment, parcel: { number: number; date: string; amount: number }) => (
    <CommitmentRow
      key={item.id}
      date={shortDate(parcel.date)}
      title={merchantLabel(item.description)}
      description={`Parcela ${parcel.number} de ${item.totalInstallments} · até ${monthInText(item.endMonth, data.currentMonth)}`}
      note={{
        text: remainingFrom(item, month) > 0 ? `Faltam ${formatAmount(remainingFrom(item, month))}` : "Última registrada",
        tone: "muted",
      }}
      progress={{ value: item.currentInstallment, max: item.totalInstallments }}
      amount={parcel.amount}
      onClick={() => onSelect({ type: "installment", item })}
    />
  );

  return (
    <>
      {rows.length + later.length > 0 ? (
        <>
          <GroupHeader total={totalOf(rows)}>Ainda faltam {formatAmount(remaining)}</GroupHeader>
          <ul>
            {rows.map((item) =>
              item.source.type === "installment"
                ? row(item.source.item, { number: item.parcelNumber ?? 0, date: item.date, amount: item.amount })
                : null
            )}
          </ul>
          {later.length > 0 && (
            <>
              <GroupHeader>Próxima parcela depois de {monthName(parseMonth(month))}</GroupHeader>
              <ul>{later.map((item) => row(item, nextParcel(item)!))}</ul>
            </>
          )}
        </>
      ) : (
        <EmptyState className="border-t" title={`Nenhuma parcela em ${monthName(parseMonth(month))}`} />
      )}
      <UnlinkedList items={items} kind="installment" month={month} onSelect={onSelect} />
    </>
  );
}

function UnlinkedList({ items, kind, month, onSelect }: Pick<CommitmentListProps, "items" | "month" | "onSelect"> & { kind: CommitmentKind }) {
  const list = items.filter((item) => item.kind === kind && item.source.type === "unlinked");
  if (list.length === 0) return null;
  return (
    <section className="mt-6" aria-label="Sem cadastro">
      <GroupHeader total={totalOf(list)}>Sem cadastro, contam só em {monthName(parseMonth(month))}</GroupHeader>
      <ul>
        {list.map((item) => (
          <CommitmentRow
            key={item.key}
            date={shortDate(item.date)}
            title={merchantLabel(item.description)}
            description={KIND_LABEL[item.kind]}
            amount={item.amount}
            onClick={() => onSelect(item.source)}
          />
        ))}
      </ul>
    </section>
  );
}
