"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { DetailPanel, EmptyState, List, ListRow, Money, SegmentedControl, monthName } from "@/components/common";
import { Block } from "@/components/month-overview/parts";
import { monthQuery } from "@/components/month-overview/view";
import { selectCashFlow, type CashFlowData, type Movement, type Review } from "@/lib/cash-flow";
import { dayHeading, groupByDay, largestFirst, statementCoverage, withoutStatement } from "@/lib/cash-flow-view";
import { merchantLabel } from "@/lib/merchant-display";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

type Row = Movement | Review;
type Panel = { title: string; body: ReactNode };
type Order = "recent" | "largest";
const muted = "text-sm leading-5 text-muted-foreground";
const jump = "inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary hover:underline";
const disclosure =
  "flex min-h-11 w-full cursor-pointer list-none items-center justify-between gap-3 rounded-sm text-left text-sm font-medium hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden";
const kinds = {
  bill: "Pagamento de fatura",
  transfer: "Transferência",
  deposit: "Aplicação",
  withdrawal: "Resgate",
  other: "Movimento bancário",
};
const ORDERS = [
  { value: "recent", label: "Mais recentes" },
  { value: "largest", label: "Maiores valores" },
] as const;

function Amount({ row }: { row: Row }) {
  if (row.cents === null) return row.unsignedCents === null ? "Sem valor em reais" : <Money value={row.unsignedCents / 100} />;
  return <Money value={row.cents / 100} sign="always" className={row.cents > 0 ? "text-primary" : ""} />;
}

function Detail({ row }: { row: Row }) {
  const bill = row.cents !== null && row.bill;
  const label = merchantLabel(row.description);
  return (
    <div className="space-y-2 border-t py-3 [overflow-wrap:anywhere]">
      <p className="font-medium">{label}</p>
      {label !== row.description && <p className={muted}>No extrato: {row.description}</p>}
      <p className={muted}>
        {formatDate(row.date)} · {row.account}
      </p>
      <p className="font-semibold">
        <Amount row={row} />
      </p>
      {row.cents !== null && <p>{kinds[row.kind]}</p>}
      {row.note && <p className={muted}>{row.note}</p>}
      {row.cents !== null && row.kind === "transfer" && (
        <p className={muted}>
          {row.counterpart
            ? `A outra ponta está em ${row.counterpart}.`
            : "A outra conta não apareceu neste período. O valor continua em entrou ou saiu."}
        </p>
      )}
      {row.cents !== null && row.kind === "bill" && (
        <p className={muted}>As compras contam no gasto do mês em que foram feitas. Aqui entra só o pagamento.</p>
      )}
      {bill ? (
        <>
          <p className={muted}>
            {bill.confirmed
              ? "Fatura ligada a este pagamento."
              : "Cartão provável, pelo crédito do mesmo valor. O vencimento não foi confirmado."}
          </p>
          <Link
            prefetch={false}
            className={jump}
            href={`/bills?${monthQuery(bill)}&origin=${encodeURIComponent(bill.origin)}`}
          >
            Ver fatura · {bill.origin} · {monthName(bill)} de {bill.year} →
          </Link>
          {bill.purchases?.length ? (
            <div>
              <h3 className="section-title mb-2">Compras nesta fatura</h3>
              <List>
                {bill.purchases.map((item, index) => {
                  const [year, month] = item.date.split("-").map(Number);
                  return (
                    <ListRow
                      key={index}
                      title={merchantLabel(item.description)}
                      description={formatDate(item.date) + " · Ver calendário de " + monthName({ month })}
                      value={<Money value={item.cents / 100} />}
                      href={`/dashboard?${monthQuery({ year, month })}`}
                    />
                  );
                })}
              </List>
            </div>
          ) : null}
        </>
      ) : (
        row.cents !== null && row.kind === "bill" && <p className={muted}>Não foi possível saber de qual cartão.</p>
      )}
    </div>
  );
}

function rowLabel(row: Row) {
  if (row.cents === null) return row.note;
  if (row.kind === "transfer") return row.counterpart ? "Entre suas contas" : kinds.transfer;
  return row.kind === "other" ? null : kinds[row.kind];
}

function Rows({ rows, open, withDate }: { rows: Row[]; open: (panel: Panel) => void; withDate?: boolean }) {
  return (
    <List>
      {rows.map((row, index) => (
        <ListRow
          key={index}
          title={merchantLabel(row.description)}
          description={[withDate && formatDate(row.date).slice(0, 5), row.account, rowLabel(row)].filter(Boolean).join(" · ")}
          value={<Amount row={row} />}
          onClick={() => open({ title: "Detalhe do lançamento", body: <Detail row={row} /> })}
        />
      ))}
    </List>
  );
}

function Movements({ data, open }: { data: CashFlowData; open: (panel: Panel) => void }) {
  const [order, setOrder] = useState<Order>("recent");
  const { movements, pending } = data;
  if (!movements.length && !pending.length) return null;
  return (
    <Block title="Movimentos">
      {movements.length > 1 && (
        <SegmentedControl label="Ordem dos movimentos" options={ORDERS} value={order} onChange={setOrder} className="mb-3" />
      )}
      {order === "largest" ? (
        <Rows rows={largestFirst(movements)} open={open} withDate />
      ) : (
        <>
          {pending.length > 0 && (
            <section aria-label="Aguardando o banco" className="mb-4">
              <h3 className="pb-1 pt-2 text-xs font-medium text-muted-foreground">Aguardando o banco · fora dos totais</h3>
              <Rows rows={[...pending].reverse()} open={open} withDate />
            </section>
          )}
          {groupByDay(movements).map((day) => (
            <section key={day.date} aria-label={dayHeading(day.date)} className="mb-4">
              <h3 className="pb-1 pt-2 text-xs font-medium text-muted-foreground first-letter:uppercase">
                {dayHeading(day.date)}
              </h3>
              <Rows rows={day.rows} open={open} />
            </section>
          ))}
        </>
      )}
    </Block>
  );
}

function Explanation({ data }: { data: CashFlowData }) {
  const { comparison: c, totals, calendar, period } = data;
  if (!c || !totals || !calendar) return null;
  const adjustments: [string, number][] = [
    ["Menos compras no cartão de crédito", -c.cardCents],
    ["Menos gastos ainda não confirmados", -c.pendingCents],
    ["Mais faturas pagas", c.billCents],
    ["Mais aplicações", c.depositCents],
    ["Mais transferências enviadas", c.transferCents],
    ["Outras diferenças", c.residualCents],
  ];
  return (
    <>
      <p className={muted}>
        O gasto do mês conta cada compra na data em que foi feita. O que saiu das contas conta o dinheiro que deixou as
        contas com extrato: as compras no crédito saem só quando a fatura é paga.
      </p>
      {calendar.some((row) => row.pending) && (
        <p className={cn(muted, "mt-2")}>
          O gasto do mês inclui {formatCurrency(c.budgetPendingCents / 100)} ainda não confirmados pelo banco.
        </p>
      )}
      <dl className="my-4 rounded-lg bg-muted px-4">
        {(
          [
            ["Gasto do mês", c.spendingCents],
            ...adjustments.filter(([, cents]) => cents !== 0),
            ["Saiu das contas", totals.outflowCents],
          ] as [string, number][]
        ).map(([label, cents]) => (
          <div
            key={label}
            className="flex items-center justify-between gap-3 border-t py-3 first:border-0 last:font-semibold"
          >
            <dt>{label}</dt>
            <dd>
              <Money value={cents / 100} />
            </dd>
          </div>
        ))}
      </dl>
      {c.residualCents !== 0 && (
        <p className={muted}>
          Outras diferenças podem vir de datas diferentes, juros, lançamentos sem extrato ou débitos sem identificação.
        </p>
      )}
      <Link prefetch={false} className={jump} href={`/dashboard?${monthQuery(period)}`}>
        Ver o mês no calendário · {monthName(period)} de {period.year} →
      </Link>
      <h3 className="section-title my-2">Compras que formam o gasto</h3>
      {calendar.map((row, index) => (
        <div key={index} className="flex items-center justify-between gap-3 border-t py-2">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p>{merchantLabel(row.description)}</p>
            <p className="text-xs text-muted-foreground">
              {formatDate(row.date)} · {row.origin}
              {row.card && " · Crédito"}
              {row.pending && " · Não confirmado"}
            </p>
          </div>
          <Money value={row.cents / 100} />
        </div>
      ))}
    </>
  );
}

function Summary({ data, open }: { data: CashFlowData; open: (panel: Panel) => void }) {
  const { totals, movements, accounts, period } = data;
  if (!totals)
    return (
      <EmptyState
        className="my-5 border-y py-6"
        title="Sem extrato confirmado no período"
        description="Entrou e saiu aparecem quando houver movimentos confirmados pelo banco nesta seleção."
      />
    );
  const names = new Set(accounts.map((account) => account.name));
  const internal = movements.filter((row) => row.counterpart && names.has(row.counterpart));
  const neutralized = new Set(internal);
  const neutral = internal.reduce((sum, row) => sum + Math.max(0, row.cents), 0);
  const coverage = statementCoverage(accounts, period);
  const show = (title: string, rows: Movement[]) =>
    open({
      title,
      body: rows.length ? (
        rows.map((row, index) => <Detail row={row} key={index} />)
      ) : (
        <p className={muted}>Sem movimentos.</p>
      ),
    });
  const sides = [
    { label: "Entrou", cents: totals.inflowCents, credit: true },
    { label: "Saiu", cents: totals.outflowCents, credit: false },
  ];
  return (
    <section aria-label="Resumo do caixa" className="grid items-end gap-x-14 gap-y-4 py-6 md:grid-cols-2 lg:py-8">
      <div className="min-w-0">
        <button type="button" className="max-w-full text-left" onClick={() => show("Todos os movimentos", movements)}>
          <span className="flex items-center gap-1 text-muted-foreground">
            Diferença no período <ChevronRight size={16} aria-hidden="true" />
          </span>
          <Money value={totals.changeCents / 100} size={Math.abs(totals.changeCents) >= 10000000 ? "detail" : "hero"} />
        </button>
        <p className={cn(muted, "mt-2")}>Entrou menos saiu. O saldo que já estava nas contas não entra.</p>
      </div>
      <div className="min-w-0">
        {sides.map(({ label, cents, credit }) => (
          <button
            key={label}
            type="button"
            className="row-interactive flex min-h-11 w-full items-center justify-between gap-2 border-t text-left"
            onClick={() =>
              show(
                label,
                movements.filter((row) => !neutralized.has(row) && row.cents > 0 === credit)
              )
            }
          >
            {label}
            <span className="flex items-center gap-1 font-medium">
              <Money value={(credit ? cents : -cents) / 100} className={credit ? "text-primary" : ""} />
              <ChevronRight size={16} className="text-muted-foreground" aria-hidden="true" />
            </span>
          </button>
        ))}
        {neutral > 0 && (
          <p className={cn(muted, "border-t pt-2")}>
            {formatCurrency(neutral / 100)} passaram entre as suas contas e ficam fora de entrou e saiu.
          </p>
        )}
      </div>
      {coverage.length > 0 && (
        <p className={cn(muted, "md:col-span-2")}>Extrato do banco: {coverage.join(" · ")}.</p>
      )}
    </section>
  );
}

function Disclosure({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="group/more border-t">
      <summary className={disclosure}>
        {summary}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open/more:rotate-90" aria-hidden="true" />
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}

function Checks({ data, open }: { data: CashFlowData; open: (panel: Panel) => void }) {
  const { review, comparison, accounts } = data;
  const missing = withoutStatement(accounts);
  if (!review.length && !comparison && !missing.length) return null;
  const difference = comparison?.differenceCents ?? 0;
  return (
    <section aria-label="Para conferir" className="mt-4 border-b">
      {comparison && (
        <button
          type="button"
          className={cn(disclosure, "border-t")}
          onClick={() => open({ title: "O que saiu e o gasto do mês", body: <Explanation data={data} /> })}
        >
          {difference === 0
            ? "Por que o que saiu é igual ao que gastei?"
            : `Por que saíram ${formatCurrency(Math.abs(difference) / 100)} a ${difference < 0 ? "menos" : "mais"} do que gastei?`}
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      )}
      {review.length > 0 && (
        <Disclosure summary={`${review.length} ${review.length === 1 ? "lançamento fora" : "lançamentos fora"} dos totais`}>
          <p className={cn(muted, "mb-3")}>
            Registrados à mão ou com dados incompletos, sem confirmação do banco. Não entram em entrou e saiu.
          </p>
          <Rows rows={[...review].reverse()} open={open} withDate />
        </Disclosure>
      )}
      {missing.length > 0 && (
        <Disclosure summary={`${missing.length} ${missing.length === 1 ? "conta sem extrato" : "contas sem extrato"}`}>
          <p className={cn(muted, "mb-2")}>
            Contas sem movimento do banco neste período. As origens com PJ, CNPJ ou pessoa jurídica no nome contam como PJ.
          </p>
          <ul className="text-sm">
            {missing.map((account) => (
              <li key={account.name} className="border-t py-2 [overflow-wrap:anywhere]">
                {account.name} · {account.group.toUpperCase()}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </section>
  );
}

interface Props {
  data: CashFlowData;
  filter: string;
  onFilter: (value: string) => void;
  picker?: ReactNode;
}

export function CashFlow({ data, filter, onFilter, picker }: Props) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const selection = selectCashFlow(data, filter);
  const { period, accounts, movements, pending, review, totals } = selection;
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Fluxo de caixa</h1>
          <p className={cn(muted, "mt-1")}>
            {period.through
              ? `01 a ${period.through.slice(-2)} de ${monthName(period)} de ${period.year}`
              : "Mês futuro"}{" "}
            · Movimentos confirmados pelo banco
          </p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-x-5 gap-y-2">
          <select
            className="h-11 min-w-0 max-w-full truncate rounded-md border bg-background px-2 text-sm font-medium md:h-9 md:max-w-56"
            aria-label="Contas"
            value={filter}
            onChange={(event) => onFilter(event.target.value)}
          >
            {filter.startsWith("account:") && !accounts.length && <option value={filter}>Conta indisponível</option>}
            <option value="all">PF + PJ</option>
            <option value="pf">Pessoa física</option>
            <option value="pj">Pessoa jurídica</option>
            {data.accounts.map((account) => (
              <option value={"account:" + account.name} key={account.name}>
                {account.name}
              </option>
            ))}
          </select>
          {picker}
        </div>
      </header>
      <div className="max-w-3xl">
        {data.shared && (
          <p className={cn(muted, "mt-4")}>
            Extratos pessoais ficam fora dos espaços compartilhados. Só aparecem registros que você pode consultar.
          </p>
        )}
        <Summary data={selection} open={setPanel} />
        {totals && filter === "all" && !accounts.some((account) => account.group === "pj") && (
          <p className={cn(muted, "mb-4")}>Nenhuma conta PJ nesta seleção.</p>
        )}
        <Movements key={filter} data={selection} open={setPanel} />
        {!movements.length && !review.length && !pending.length && (
          <p className={muted}>Nenhum lançamento nesta seleção.</p>
        )}
        <Checks data={selection} open={setPanel} />
      </div>
      <DetailPanel title={panel?.title ?? ""} open={!!panel} onOpenChange={(value) => !value && setPanel(null)}>
        {panel?.body}
      </DetailPanel>
    </>
  );
}
