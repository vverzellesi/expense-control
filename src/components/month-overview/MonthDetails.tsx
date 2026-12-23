import { useEffect, useRef } from "react";
import Link from "next/link";
import { List, ListRow, Money, monthName } from "@/components/common";
import type { BillEvidence } from "@/lib/spending";
import type { CalendarOverview, MonthItem } from "@/lib/spending-views/month";
import { formatCurrency } from "@/lib/utils";
import { Block, MoreLink } from "./parts";
import { monthQuery, shortDay, spendingHref } from "./view";

const labels = { refund: "Estorno", interest: "Juros e encargos", income: "Receita", expense: "Gasto" };

function Items({ items }: { items: MonthItem[] }) {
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
  if (rows.length <= 5) return <List>{rows}</List>;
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
  const { details, period, totals, billEvidence } = overview;
  const { expenses, incomes, futureExpenses, futureIncomes } = details;
  const pending = expenses.filter((item) => item.pending);
  const confirmed = expenses.filter((item) => !item.pending);
  return (
    <div className="grid gap-x-14 gap-y-7 py-7 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div id="gastos-periodo" tabIndex={-1} className="min-w-0 scroll-mt-6 space-y-5">
        <Block
          title="O que entrou no gasto"
          action={<MoreLink href={spendingHref(period)}>Explorar gastos</MoreLink>}
        >
          {pending.length === 0 ? (
            <Items items={expenses} />
          ) : (
            <>
              <section
                id="gastos-confirmados"
                tabIndex={-1}
                aria-label="Gastos confirmados"
                className="scroll-mt-6"
              >
                <Amount label="Confirmado" amount={totals.expenseConfirmed} />
                <Items items={confirmed} />
              </section>
              <section
                id="gastos-provisorios"
                tabIndex={-1}
                aria-label="Gastos provisórios"
                className="scroll-mt-6"
              >
                <Amount label="Provisório" amount={totals.expensePending} />
                <Items items={pending} />
              </section>
            </>
          )}
          <Amount label="Gasto líquido" amount={totals.expense} />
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
