import { BillComposition, BillItems, EndingPurchases } from "@/components/bill-composition";
import { composeBill } from "@/lib/bill-composition";
import { BillForecast } from "@/components/bill-forecast";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { EmptyState, Money, monthName, shiftMonth, type MonthValue } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Section, SectionTitle } from "@/components/ui/section";
import type { CardStatementsResponse } from "@/lib/card-statements/types";
import { displayDate } from "./dates";
import { cn, formatCurrency } from "@/lib/utils";

const statuses = { open: "Aberta", closed: "Fechada", partial: "Parcialmente paga", paid: "Paga" };
const linkStyle = "inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline";

function destination(date: string) {
  const [year, month] = date.split("-").map(Number);
  return { label: monthName({ month }) + " de " + year, query: `month=${month}&year=${year}` };
}

function Amount({ label, cents, strong }: { label: string; cents: number | null; strong?: boolean }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t py-2.5", strong && "font-semibold")}>
      <span>{label}</span>
      {cents === null ? <span className="text-muted-foreground">Sem confirmação</span> :
        <span className="tabular-nums">{formatCurrency(cents / 100)}</span>}
    </div>
  );
}

interface Props {
  data: CardStatementsResponse;
  period: MonthValue;
  pdfSlot?: ReactNode;
}

export function StatementView({ data, period, pdfSlot }: Props) {
  const { statement, reason, shared } = data;
  if (!data.origin) return <EmptyState title="Nenhum cartão de crédito disponível" />;
  const forecast = data.forecast?.length ? <BillForecast cardId={data.origin} bills={data.forecast} openDue={statement?.status === "open" ? statement.dueDate : undefined} /> : null;
  const next = shiftMonth(period, 1);
  if (!statement && forecast) {
    return <>
      <p className="mb-4 text-muted-foreground">Sem documento confirmado para este vencimento.</p>
      {shared && <p className="mb-4 text-muted-foreground">Somente lançamentos visíveis para você neste espaço.</p>}
      {forecast}
      <div className="mt-8">{pdfSlot}</div>
    </>;
  }
  if (!statement) {
    return (
      <Section>
        <Badge variant="warning">Sem documento</Badge>
        <EmptyState title={`Fatura de ${monthName(period)} de ${period.year} indisponível`}
          description={reason === "unverified"
            ? "Não foi possível associar uma fatura bancária a este cartão e vencimento com segurança."
            : "Não há documento nem lançamentos suficientes para estimar este ciclo."} />
        {pdfSlot}
      </Section>
    );
  }

  const open = statement.source === "estimate";
  const paid = statement.paidDate && destination(statement.paidDate);
  const dates = [["Início", statement.startDate], ["Fechamento", statement.closingDate], ["Vencimento", statement.dueDate]];
  const summary = composeBill(statement, data.previous);
  const confirm = open && (!statement.closingDate || statement.items.some(item => item.outsideCycle));
  return (
    <>
      <section aria-label="Resumo da fatura" className="grid min-w-0 gap-6 pb-6 pt-2 lg:grid-cols-[336px_minmax(0,1fr)] lg:gap-14 lg:pb-9">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge>{open ? "Aberta" : "Fechada"}</Badge>
            {!open && statement.paidCents !== null && <Badge variant="outline">{statuses[statement.status]}</Badge>}
            <span className="text-[13px] text-muted-foreground">{open ? "Estimativa" : "Fatura bancária"}</span>
          </div>
          <a href="#composicao" className="inline-block max-w-full rounded-sm hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
            <span className="block text-muted-foreground">{open ? "Acumulado no ciclo" : "Total da fatura"}</span>
            <Money className="mt-0.5 block" value={statement.totalCents / 100}
              size={Math.abs(statement.totalCents) >= 100000000 ? "detail" : "hero"} />
          </a>
          {open ? (
            <p className="mt-2 text-muted-foreground">
              O valor pode mudar até o fechamento.
            </p>
          ) : (
            <div className="mt-4">
              <Amount label="Pago" cents={statement.paidCents} />
              <Amount label="A pagar" cents={statement.balanceCents} strong />
              {paid && statement.paidDate && (
                <Link className={linkStyle} href={`/caixa?${paid.query}`} prefetch={false}>
                  Ver débito de {displayDate(statement.paidDate)} no caixa <ArrowRight className="size-4" aria-hidden />
                </Link>
              )}
            </div>
          )}
        </div>
        <div className="min-w-0 self-center">
          <SectionTitle>{open ? "Ciclo previsto" : "Ciclo da fatura"}</SectionTitle>
          <dl className="mb-4 mt-5 grid grid-cols-3 gap-1 border-t-2 border-primary/40">
            {dates.map(([label, day]) => (
              <div key={label} className="relative pt-3">
                <span aria-hidden className="absolute -top-1.5 size-2.5 rounded-full bg-primary" />
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-xs font-medium tabular-nums sm:text-sm">{day ? displayDate(day) : "Indisponível"}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {statement.updatedAt ? `Atualização em ${displayDate(statement.updatedAt)}.` : "Atualização indisponível."}
            {confirm && <span className="inline-block text-warning sm:ml-2">Fechamento a confirmar</span>}
          </p>
          {shared && <p className="mt-2 text-muted-foreground">Somente lançamentos visíveis para você neste espaço.</p>}
        </div>
      </section>

      <div id="composicao" className="grid scroll-mt-4 gap-6 border-t py-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-14">
        <BillComposition bill={statement} previous={data.previous} summary={summary} />
        <div className="min-w-0 space-y-5">
          <EndingPurchases bill={statement} summary={summary} />
          {open ? forecast : (
            <Link className={linkStyle} prefetch={false}
              href={`/bills?month=${next.month}&year=${next.year}&origin=${encodeURIComponent(data.origin)}`}>
              Ver próxima fatura <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      </div>
      <BillItems bill={statement} groups={summary.groups} />
      {open && pdfSlot && <div className="mt-6">{pdfSlot}</div>}
    </>
  );
}
