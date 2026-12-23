import { useEffect, useRef, useState } from "react";
import { labels as segmentLabels } from "@/components/bill-composition/labels";
import Link from "next/link";
import { DetailPanel, List, ListRow, Money, monthName } from "@/components/common";
import type { BillEvidence, SpendingSegment } from "@/lib/spending";
import type { CalendarOverview, MonthItem } from "@/lib/spending-views/month";
import { formatCurrency } from "@/lib/utils";
import { Block, MoreLink } from "./parts";
import { monthQuery, shortDay, spendingHref } from "./view";

const labels = { refund: "Estorno", interest: "Juros e encargos", income: "Receita", expense: "Gasto" };

function Items({ items, showAll }: { items: MonthItem[]; showAll?: boolean }) {
  const rows = [...items]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((item) => (
      <ListRow
        key={item.id + item.kind}
        title={<span title={item.description}>{item.description}</span>}
        leading={shortDay(item.date)}
        description={[
          item.pending && "Provisório",
          item.installmentNumber && `Parcela ${item.installmentNumber}`,
          labels[item.kind],
          item.origin,
        ]
          .filter(Boolean)
          .join(" · ")}
        value={<Money value={item.amount} />}
      />
    ));
  if (!rows.length) return <p className="border-t py-3 text-muted-foreground">Sem lançamentos no período.</p>;
  if (showAll || rows.length <= 5) return <List>{rows}</List>;
  return (
    <>
      <List>{rows.slice(0, 5)}</List>
      <details>
        <summary className="cursor-pointer border-t py-3 text-sm font-medium text-primary">
          Ver todos os lançamentos ({rows.length})
        </summary>
        <List>{rows.slice(5)}</List>
      </details>
    </>
  );
}

function Amount({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 border-t py-2 font-medium">
      <span>{label}</span>
      <Money value={amount} />
    </div>
  );
}

function BillAdjustments({ evidence }: { evidence: BillEvidence }) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    // A âncora ainda não existe enquanto o mês carrega.
    if (window.location.hash === "#ajustes-fatura") section.current?.focus();
  }, []);
  if (!evidence.hasAdjustment && !evidence.hasUndetailedBills) return null;
  const cards = new Map(evidence.bills.map(({ origin, billMonth: month, billYear: year }) =>
    [origin + monthQuery({ month, year }), { origin, period: { month, year } }]));
  return (
    <section ref={section} id="ajustes-fatura" tabIndex={-1} aria-label="Ajustes de fatura" className="scroll-mt-6 text-sm">
      <h3 className="mb-2 font-medium">Ajustes de fatura</h3>
      <Amount label="Desconsiderado para evitar duplicidade" amount={evidence.ignoredTotal} />
      <Amount label="Fatura sem detalhe · incluída no gasto" amount={evidence.undetailedTotal} />
      <p className="text-pretty text-xs leading-5 text-muted-foreground">
        Ciclo histórico incerto. Sem o fechamento da época, a parte sem detalhe é uma estimativa. Os juros entram
        separadamente.
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer py-1 font-medium">Conferir valores por fatura</summary>
        {evidence.bills.map((bill, index) => (
          <div key={index} className="border-t py-2">
            <p className="font-medium">
              {bill.origin} · {monthName({ month: bill.billMonth })} de {bill.billYear}
            </p>
            <p className="text-muted-foreground">
              Total informado de {formatCurrency(bill.billTotal)}. Compras líquidas estimadas no ciclo de{" "}
              {formatCurrency(bill.itemizedTotal)}. Desconsiderado {formatCurrency(bill.ignoredAmount)}. Sem
              detalhe {formatCurrency(bill.undetailedAmount)}.
              {bill.interestAmount > 0 && ` Juros de ${formatCurrency(bill.interestAmount)}.`}
            </p>
          </div>
        ))}
      </details>
      {Array.from(cards, ([key, { origin, period }]) => (
        <Link
          key={key}
          href={`/bills?${monthQuery(period)}&origin=${encodeURIComponent(origin)}`}
          className="block break-words py-2 font-medium text-primary hover:underline"
        >
          Ver faturas de {monthName(period)} de {period.year} · {origin}
        </Link>
      ))}
    </section>
  );
}

export function MonthDetails({ overview }: { overview: CalendarOverview }) {
  const { details, period, totals, billEvidence, breakdown, comparison } = overview;
  const [selected, setSelected] = useState<SpendingSegment | "all" | null>(null);
  const part = breakdown.find(row => row.segment === selected);
  const { expenses, incomes, futureExpenses, futureIncomes } = details;
  const items = period.status === "future" ? futureExpenses : expenses;
  const pending = expenses.filter((item) => item.pending);
  const confirmed = expenses.filter((item) => !item.pending);
  return (
    <div className="grid gap-x-14 gap-y-7 py-7 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div id="gastos-periodo" tabIndex={-1} className="min-w-0 scroll-mt-6 space-y-5">
        <Block
          title="Divisão do gasto"
          action={<MoreLink href={spendingHref(period)}>Explorar gastos</MoreLink>}
        >
          {breakdown.length > 0 && (
            <>
              <p className="mb-2 text-[13px] text-muted-foreground">
                Variação em relação a {monthName(comparison.previousMonth)}
                {comparison.basis === "sameDay" && ` até o dia ${comparison.previousThroughDay}`}
              </p>
              <List>
                {breakdown.map(({ segment, current, difference }) => (
                  <ListRow
                    key={segment}
                    title={segmentLabels[segment]}
                    description={totals.expense !== 0 && (
                      <span className="tabular-nums">
                        {(current / totals.expense).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 })} do gasto
                      </span>
                    )}
                    value={<Money value={current} />}
                    valueDescription={<Money value={difference} sign="always" />}
                    onClick={() => setSelected(segment)}
                  />
                ))}
              </List>
            </>
          )}
          {items.length > 0 ? (
            <button type="button" className="min-h-11 w-full border-t text-left text-sm font-medium text-primary hover:underline"
              onClick={() => setSelected("all")}>
              Ver todos os lançamentos do gasto
            </button>
          ) : (
            <p className="border-t py-3 text-muted-foreground">Sem gastos no período.</p>
          )}
          <DetailPanel
            open={selected !== null}
            onOpenChange={open => { if (!open) setSelected(null); }}
            title={part ? segmentLabels[part.segment] : "Gasto líquido"}
            description={`1 a ${comparison.throughDay} de ${monthName(period)} de ${period.year}`}
          >
            {selected && (
              <>
                <Money size="detail" value={part?.current ?? totals.expense} className="mb-4 block" />
                <Items showAll items={part ? items.filter(item => item.segment === part.segment) : items} />
              </>
            )}
          </DetailPanel>
          {pending.length > 0 && (
            <details>
              <summary className="cursor-pointer border-t py-3 text-sm font-medium">Conferir por situação</summary>
              <section id="gastos-confirmados" tabIndex={-1} aria-label="Gastos confirmados" className="scroll-mt-6">
                <Amount label="Confirmado" amount={totals.expenseConfirmed} />
                <Items items={confirmed} />
              </section>
              <section id="gastos-provisorios" tabIndex={-1} aria-label="Gastos provisórios" className="scroll-mt-6">
                <Amount label="Provisório" amount={totals.expensePending} />
                <Items items={pending} />
              </section>
            </details>
          )}
        </Block>
        {billEvidence && <BillAdjustments evidence={billEvidence} />}
      </div>
      <div className="min-w-0 space-y-6">
        {incomes && totals.income !== null && totals.balance !== null && (
          <section id="receitas-periodo" tabIndex={-1} aria-label="Receitas do período" className="scroll-mt-6">
            <h2 className="section-title mb-2">Receitas do período</h2>
            <Items items={incomes} />
            <Amount label="Total de receitas" amount={totals.income} />
            {incomes.some((item) => item.pending) &&
              totals.incomePending !== null &&
              totals.incomeConfirmed !== null && (
                <p className="mb-2 text-sm text-muted-foreground">
                  Confirmado {formatCurrency(totals.incomeConfirmed)} · Provisório{" "}
                  {formatCurrency(totals.incomePending)}
                </p>
              )}
            <div id="resultado-periodo" tabIndex={-1} className="scroll-mt-6">
              <Amount label="Receitas menos gastos" amount={totals.balance} />
              <p className="break-words text-sm text-muted-foreground">
                {formatCurrency(totals.income)} menos {formatCurrency(totals.expense)}. Estornos reduzem o gasto.
              </p>
            </div>
          </section>
        )}
        {(futureExpenses.length > 0 || !!futureIncomes?.length) && (
          <Block title="Lançamentos futuros">
            <p className="mb-3 text-sm text-muted-foreground">Já registrados, fora do resultado até hoje.</p>
            {futureExpenses.length > 0 && (
              <>
                <Amount label="Gastos futuros" amount={totals.expenseScheduled} />
                <Items items={futureExpenses} />
              </>
            )}
            {!!futureIncomes?.length && totals.incomeScheduled !== null && (
              <>
                <Amount label="Receitas futuras" amount={totals.incomeScheduled} />
                <Items items={futureIncomes} />
              </>
            )}
          </Block>
        )}
      </div>
    </div>
  );
}
