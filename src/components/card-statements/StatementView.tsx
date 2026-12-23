import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { EmptyState, Money, monthName, type MonthValue } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Section, SectionHeader, SectionTitle } from "@/components/ui/section";
import type { CardStatementsResponse, StatementItem, StatementKind } from "@/lib/card-statements/types";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

const labels = {
  previous: "Saldo anterior", purchase: "Compras", installment: "Parcelas", fee: "Tarifas e encargos",
  interest: "Juros", credit: "Créditos e estornos", advance: "Antecipações", payment: "Pagamentos no cartão",
};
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

function Item({ item }: { item: StatementItem }) {
  const month = item.date && destination(item.date);
  const calendar = month && item.kind !== "payment" && item.kind !== "previous" && item.kind !== "advance";
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-t py-3">
      <div className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
        <div className="font-medium">{item.description}</div>
        <div className="mt-1 text-[13px] text-muted-foreground">
          {item.date && formatDate(item.date) + " · "}{labels[item.kind]}
          {item.pending && " · Pendente"}
        </div>
        {item.outsideCycle && <p className="text-xs text-warning">Antes do início previsto</p>}
        {calendar && month && (
          <Link className="inline-block py-1 text-[13px] font-medium text-primary hover:underline"
            href={`/dashboard?${month.query}`} prefetch={false}>Ver {month.label} no calendário</Link>
        )}
      </div>
      <Money className="font-medium" value={item.cents / 100} />
    </li>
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
  const groups = (Object.keys(labels) as StatementKind[]).flatMap(kind => {
    const items = statement.items.filter(item => item.kind === kind);
    return items.length ? [{ kind, cents: items.reduce((sum, item) => sum + item.cents, 0) }] : [];
  });
  const difference = statement.differenceCents;
  const totalLabel = open ? "Estimativa" : "Total do banco";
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
            <p className="mt-2 leading-relaxed text-muted-foreground">
              O valor pode mudar até o fechamento. A estimativa não confirma uma saída no caixa.
            </p>
          ) : (
            <div className="mt-4">
              <Amount label="Pago" cents={statement.paidCents} />
              <Amount label="A pagar" cents={statement.balanceCents} strong />
              {paid && statement.paidDate && (
                <Link className={linkStyle} href={`/caixa?${paid.query}`} prefetch={false}>
                  Ver débito de {formatDate(statement.paidDate)} no caixa <ArrowRight className="size-4" aria-hidden />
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
                <dd className="mt-1 text-[13px] font-medium tabular-nums sm:text-sm">{day ? formatDate(day) : "Indisponível"}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {!open ? "O banco informa o vencimento. As datas de início e fechamento não estão disponíveis."
              : statement.closingDate ? "Datas previstas pela regra atual do cartão."
              : "O cadastro diverge das três últimas faturas. Vencimento estimado pelo histórico. Sem corte confirmado, o valor inclui apenas pendências do banco."}
            {" "}{statement.updatedAt ? `Atualização em ${formatDate(statement.updatedAt)}.` : "Atualização indisponível."}
          </p>
          {shared && <p className="mt-2 text-muted-foreground">Somente lançamentos visíveis para você neste espaço.</p>}
          {statement.startDate && statement.items.some(item => item.outsideCycle) && (
            <p className="mt-2 text-warning">O corte pode ter mudado. A estimativa inclui pendências anteriores ao início previsto, após a última compra da fatura fechada.</p>
          )}
        </div>
      </section>
      {open && pdfSlot}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-14">
        <Section id="composicao" className="scroll-mt-4">
          <SectionHeader><SectionTitle>Composição</SectionTitle></SectionHeader>
          <ul>{statement.items.map((item, i) => <Item key={i} item={item} />)}</ul>
          {!!difference && <Amount label="Diferença sem detalhe" cents={difference} />}
          <Amount label={totalLabel} cents={statement.totalCents} strong />
          {!!statement.excluded?.length && (
            <details className="mt-3">
              <summary className="cursor-pointer font-medium text-primary">Fora da estimativa ({statement.excluded.length})</summary>
              <p className="my-2 text-muted-foreground">Não há vínculo de pagamento ou saldo anterior com este ciclo.</p>
              <ul>{statement.excluded.map((item, i) => <Item key={i} item={item} />)}</ul>
            </details>
          )}
        </Section>
        <Section>
          <SectionHeader>
            <SectionTitle>Conferência</SectionTitle>
            <p className="text-muted-foreground">
              {open ? "Aguardando fechamento" : difference ? "Composição parcial" : "Composição confere com o total"}
            </p>
          </SectionHeader>
          {groups.map(group => <Amount key={group.kind} label={labels[group.kind]} cents={group.cents} />)}
          {difference !== null && <Amount label="Ajuste sem identificação" cents={difference} />}
          <Amount label={totalLabel} cents={statement.totalCents} strong />
          {groups.some(group => group.kind === "payment") && (
            <p className="mt-2 text-muted-foreground">Os créditos de pagamento já entram no total do banco. Eles podem liquidar a fatura anterior.</p>
          )}
          {!open && !paid && (
            <p className="mt-2 text-muted-foreground">Sem débito confirmado para esta fatura. O total do banco pode ser diferente do saldo a pagar.</p>
          )}
        </Section>
      </div>
    </>
  );
}
