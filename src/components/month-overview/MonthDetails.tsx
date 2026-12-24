"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { labels as segmentLabels } from "@/components/bill-composition/labels";
import { DetailPanel, List, ListRow, Money, monthName } from "@/components/common";
import { isUnnamedCardPurchase, merchantLabel } from "@/lib/merchant-display";
import type { BillEvidence, SpendingSegment } from "@/lib/spending";
import type { CalendarOverview, MonthItem } from "@/lib/spending-views/month";
import { cn, formatCurrency } from "@/lib/utils";
import { Block, MoreLink } from "./parts";
import { PurchaseTrail } from "./PurchaseTrail";
import { monthQuery, shortDay, spendingHref } from "./view";

const labels = { refund: "Estorno", interest: "Juros e encargos", income: "Receita", expense: "Gasto" };

/**
 * Lançamentos com o nome de exibição. Data, tipo e conta diferenciam nomes iguais.
 * Com showOriginal, a descrição do banco aparece quando o nome de exibição é outro.
 */
function Items({ items, showAll, showOriginal }: { items: MonthItem[]; showAll?: boolean; showOriginal?: boolean }) {
  const rows = [...items]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((item) => {
      const label = merchantLabel(item.description);
      return (
        <ListRow
          key={item.id + item.kind}
          title={<span title={item.description}>{label}</span>}
          leading={shortDay(item.date)}
          description={[
            item.pending && (isUnnamedCardPurchase(item.description) ? "Provisório, nome aguardando o banco" : "Provisório"),
            item.installmentNumber && `Parcela ${item.installmentNumber}`,
            labels[item.kind],
            item.origin,
            showOriginal && label !== item.description && item.description,
          ]
            .filter(Boolean)
            .join(" · ")}
          value={<Money value={item.amount} />}
        />
      );
    });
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

/** Divisão do gasto e receitas do período, sem repetir os totais do resumo. */
export function MonthDetails({ overview }: { overview: CalendarOverview }) {
  const { details, period, totals, breakdown, comparison } = overview;
  const [selected, setSelected] = useState<SpendingSegment | "all" | null>(null);
  const part = breakdown.find(row => row.segment === selected);
  const { expenses, incomes, futureExpenses } = details;
  const items = period.status === "future" ? futureExpenses : expenses;
  return (
    <div className="grid gap-x-14 gap-y-7 border-t py-7 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div id="gastos-periodo" tabIndex={-1} className="min-w-0 scroll-mt-6">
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
                <Items showAll showOriginal items={part ? items.filter(item => item.segment === part.segment) : items} />
              </>
            )}
          </DetailPanel>
        </Block>
      </div>
      {incomes && totals.income !== null && (
        <section id="receitas-periodo" tabIndex={-1} aria-label="Receitas do período" className="min-w-0 scroll-mt-6">
          <h2 className="section-title mb-1.5 flex min-h-7 items-center">Receitas do período</h2>
          <Items items={incomes} />
        </section>
      )}
    </div>
  );
}

/** Âncoras que ficam dentro da conferência. Um link para elas abre o bloco. */
const CHECK_ANCHORS = [
  "conferencia", "gastos-confirmados", "gastos-provisorios", "resultado-periodo", "ajustes-fatura", "lancamentos-futuros",
];
const anchorOf = (href: string | null) => (href?.startsWith("#") ? href.slice(1) : null);

/**
 * "Conferência do cálculo", recolhida no fim: de onde vem cada número do topo.
 * Abre sozinha quando o endereço ou um link da página aponta para dentro dela.
 */
export function MonthCheck({ overview }: { overview: CalendarOverview }) {
  const { details, period, totals, billEvidence, scope, cycleUncertain, comparison } = overview;
  const [open, setOpen] = useState(false);
  const { expenses, incomes, futureExpenses, futureIncomes } = details;
  const pending = expenses.filter((item) => item.pending);
  const confirmed = expenses.filter((item) => !item.pending);
  const adjustments = !!billEvidence && (billEvidence.hasAdjustment || billEvidence.hasUndetailedBills);
  const future = futureExpenses.length > 0 || !!futureIncomes?.length;
  const previousMonth = monthName(comparison.previousMonth);
  const trail = scope === "personal" && expenses.length > 0;
  const contents = [
    pending.length > 0 && "confirmado e provisório",
    adjustments && "ajustes de fatura",
    cycleUncertain?.previous && `comparação com ${previousMonth}`,
    future && "lançamentos futuros",
    trail && "acompanhar uma compra",
    "cobertura",
  ].filter(Boolean).join(", ");

  useEffect(() => {
    if (CHECK_ANCHORS.includes(window.location.hash.slice(1))) setOpen(true);
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a");
      const anchor = anchorOf(link?.getAttribute("href") ?? null);
      if (anchor && CHECK_ANCHORS.includes(anchor)) setOpen(true);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  useEffect(() => {
    if (!open) return;
    const id = window.location.hash.slice(1);
    const target = CHECK_ANCHORS.includes(id) ? document.getElementById(id) : null;
    target?.scrollIntoView?.({ block: "start" });
    target?.focus({ preventScroll: true });
  }, [open]);

  return (
    <section id="conferencia" tabIndex={-1} className="scroll-mt-6 border-t">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="conferencia-conteudo"
          onClick={() => setOpen(!open)}
          className="flex min-h-14 w-full items-center gap-4 rounded-sm py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="min-w-0 flex-1">
            <span className="section-title block">Conferência do cálculo</span>
            <span className="block text-[13px] font-normal leading-[18px] text-muted-foreground first-letter:uppercase">
              {contents}
            </span>
          </span>
          <ChevronDown
            className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </h2>
      <div id="conferencia-conteudo" hidden={!open}>
        {open && (
          <div className="grid gap-x-14 gap-y-7 pb-6 pt-2 lg:grid-cols-2">
            <div className="min-w-0 space-y-6">
              {pending.length > 0 && (
                <div className="space-y-3">
                  <h3 className="font-medium">Confirmado e provisório</h3>
                  <section id="gastos-confirmados" tabIndex={-1} aria-label="Gastos confirmados" className="scroll-mt-6">
                    <Amount label="Confirmado pelo banco" amount={totals.expenseConfirmed} />
                    <Items showOriginal items={confirmed} />
                  </section>
                  <section id="gastos-provisorios" tabIndex={-1} aria-label="Gastos provisórios" className="scroll-mt-6">
                    <Amount label="Provisório, já incluído no gasto" amount={totals.expensePending} />
                    <Items showOriginal items={pending} />
                  </section>
                </div>
              )}
              {incomes && totals.income !== null && totals.balance !== null && (
                <section id="resultado-periodo" tabIndex={-1} aria-label="Receitas menos gastos" className="scroll-mt-6 text-sm">
                  <h3 className="mb-2 font-medium">Receitas menos gastos</h3>
                  <p className="break-words text-muted-foreground">
                    {formatCurrency(totals.income)} de receitas menos {formatCurrency(totals.expense)} de gasto.
                    Estornos reduzem o gasto.
                    {incomes.some((item) => item.pending) &&
                      totals.incomePending !== null &&
                      totals.incomeConfirmed !== null &&
                      ` Receitas confirmadas ${formatCurrency(totals.incomeConfirmed)} e provisórias ${formatCurrency(totals.incomePending)}.`}
                  </p>
                </section>
              )}
              {billEvidence && <BillAdjustments evidence={billEvidence} />}
              {cycleUncertain?.previous && (
                <section id="comparacao-fatura" aria-label={`Comparação com ${previousMonth}`} className="text-sm">
                  <h3 className="mb-2 font-medium">Comparação com {previousMonth}</h3>
                  <p className="text-pretty text-muted-foreground">
                    {cycleUncertain.previousEstimated
                      ? `A comparação com ${previousMonth} usa uma parte estimada da fatura daquele mês.`
                      : `Em ${previousMonth}, o pagamento da fatura também não entra de novo no gasto, porque as compras já contam.`}
                  </p>
                </section>
              )}
            </div>
            <div className="min-w-0 space-y-6">
              {future && (
                <section id="lancamentos-futuros" tabIndex={-1} aria-label="Lançamentos futuros" className="scroll-mt-6">
                  <h3 className="font-medium">Lançamentos futuros</h3>
                  <p className="mb-2 text-sm text-muted-foreground">Já registrados, fora do resultado até hoje.</p>
                  {futureExpenses.length > 0 && (
                    <>
                      <Amount label="Gastos futuros" amount={totals.expenseScheduled} />
                      <Items showOriginal items={futureExpenses} />
                    </>
                  )}
                  {!!futureIncomes?.length && totals.incomeScheduled !== null && (
                    <>
                      <Amount label="Receitas futuras" amount={totals.incomeScheduled} />
                      <Items showOriginal items={futureIncomes} />
                    </>
                  )}
                </section>
              )}
              {trail && (
                <div className="border-t">
                  <PurchaseTrail key={monthQuery(period)} period={period} />
                </div>
              )}
              <section aria-label="Cobertura" className="text-sm">
                <h3 className="mb-1 font-medium">Cobertura</h3>
                <p className="text-pretty text-muted-foreground">
                  {scope === "personal"
                    ? "PF e PJ identificadas pelo nome da origem. A cobertura pode ser parcial."
                    : scope === "own"
                      ? "Só os seus lançamentos no espaço."
                      : "Lançamentos visíveis do espaço."}
                </p>
              </section>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
