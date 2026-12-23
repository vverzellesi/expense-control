"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { DetailPanel, EmptyState, List, ListRow, Money, monthName } from "@/components/common";
import { Block } from "@/components/month-overview/parts";
import { monthQuery } from "@/components/month-overview/view";
import { selectCashFlow, type CashFlowData, type Movement, type Review } from "@/lib/cash-flow";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

type Row = Movement | Review;
type Panel = { title: string; body: ReactNode };
const muted = "text-sm leading-5 text-muted-foreground";
const jump = "inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary hover:underline";
const kinds = {
  bill: "Pagamento de fatura",
  transfer: "Transferência",
  deposit: "Aplicação",
  withdrawal: "Resgate",
  other: "Movimento bancário",
};

function Amount({ row }: { row: Row }) {
  if (row.cents === null) return row.unsignedCents === null ? "A conferir" : <Money value={row.unsignedCents / 100} />;
  return <Money value={row.cents / 100} sign="always" className={row.cents > 0 ? "text-primary" : ""} />;
}

function Detail({ row }: { row: Row }) {
  const bill = row.cents !== null && row.bill;
  return (
    <div className="space-y-2 border-t py-3 [overflow-wrap:anywhere]">
      <p className="font-medium">{row.description}</p>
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
            ? `Outra ponta em ${row.counterpart}.`
            : "Outra ponta não identificada neste período. O movimento permanece no caixa."}
        </p>
      )}
      {row.cents !== null && row.kind === "bill" && (
        <p className={muted}>
          As compras entram no calendário nas datas registradas. Só o débito na conta entra no caixa.
        </p>
      )}
      {bill ? (
        <>
          <p className={muted}>
            {bill.confirmed
              ? "Fatura vinculada ao lançamento."
              : "Cartão provável pelo crédito correspondente. Confira as compras no mês do pagamento. O vencimento não foi confirmado."}
          </p>
          <Link
            prefetch={false}
            className={jump}
            href={`/bills?${monthQuery(bill)}&origin=${encodeURIComponent(bill.origin)}`}
          >
            Conferir fatura e compras · {bill.origin} · {monthName(bill)} de {bill.year} →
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
                      title={item.description}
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
        row.cents !== null && row.kind === "bill" && <p className={muted}>Sem vínculo inequívoco com um cartão.</p>
      )}
    </div>
  );
}

function Rows({ rows, open }: { rows: Row[]; open: (panel: Panel) => void }) {
  return (
    <List>
      {rows.map((row, index) => {
        const label =
          row.cents === null
            ? row.note
            : row.kind === "transfer"
              ? row.counterpart
                ? "Entre contas"
                : "Outra ponta a conferir"
              : row.kind === "other"
                ? row.note
                : kinds[row.kind];
        return (
          <ListRow
            key={index}
            title={row.description}
            description={[formatDate(row.date).slice(0, 5), row.account, label].filter(Boolean).join(" · ")}
            value={<Amount row={row} />}
            onClick={() => open({ title: "Detalhe do lançamento", body: <Detail row={row} /> })}
          />
        );
      })}
    </List>
  );
}

function Explanation({ data }: { data: CashFlowData }) {
  const { comparison: c, totals, calendar, period } = data;
  if (!c || !totals || !calendar) return null;
  const adjustments: [string, number][] = [
    ["Retirar compras líquidas no crédito", -c.cardCents],
    ["Retirar pendências fora do cartão", -c.pendingCents],
    ["Somar pagamentos de faturas", c.billCents],
    ["Somar aplicações", c.depositCents],
    ["Somar transferências de saída", c.transferCents],
    ["Restante a conferir", c.residualCents],
  ];
  return (
    <>
      <p className={muted}>
        O calendário considera a data registrada. As saídas consideram os débitos confirmados nas contas com extrato.
      </p>
      {calendar.some((row) => row.pending) && (
        <p className="mt-2 text-sm text-warning">
          O gasto inclui {formatCurrency(c.budgetPendingCents / 100)} pendentes no orçamento. Os provisórios no cartão
          já estão no crédito líquido.
        </p>
      )}
      <dl className="my-4 rounded-lg bg-muted px-4">
        {(
          [
            ["Gasto do calendário", c.spendingCents],
            ...adjustments.filter(([, cents]) => cents !== 0),
            ["Saídas das contas", totals.outflowCents],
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
          O restante pode incluir datas diferentes, juros, registros sem extrato ou débitos sem identificação.
        </p>
      )}
      <Link prefetch={false} className={jump} href={`/dashboard?${monthQuery(period)}`}>
        Ver mês calendário · {monthName(period)} de {period.year} →
      </Link>
      <h3 className="section-title my-2">Composição do gasto</h3>
      {calendar.map((row, index) => (
        <div key={index} className="flex items-center justify-between gap-3 border-t py-2">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p>{row.description}</p>
            <p className="text-xs text-muted-foreground">
              {formatDate(row.date)} · {row.origin}
              {row.card && " · Crédito"}
              {row.pending && " · Pendente"}
            </p>
          </div>
          <Money value={row.cents / 100} />
        </div>
      ))}
    </>
  );
}

function Summary({ data, open }: { data: CashFlowData; open: (panel: Panel) => void }) {
  const { totals, movements, accounts, comparison } = data;
  if (!totals)
    return (
      <EmptyState
        className="my-5 border-y py-6"
        title="Sem extrato confirmado no período"
        description="A variação fica indisponível até haver movimentações confirmadas nesta seleção."
      />
    );
  const names = new Set(accounts.map((account) => account.name));
  const internal = movements.filter((row) => row.counterpart && names.has(row.counterpart));
  const neutralized = new Set(internal);
  const neutral = internal.reduce((sum, row) => sum + Math.max(0, row.cents), 0);
  const max = Math.max(1, totals.inflowCents, totals.outflowCents);
  const bars = [
    { label: "Entradas", name: "Entrou", cents: totals.inflowCents, credit: true },
    { label: "Saídas", name: "Saiu", cents: totals.outflowCents, credit: false },
  ];
  const difference = comparison?.differenceCents ?? 0;
  const show = (title: string, rows: Movement[]) =>
    open({
      title,
      body: rows.length ? (
        rows.map((row, index) => <Detail row={row} key={index} />)
      ) : (
        <p className={muted}>Sem movimentos nesta composição.</p>
      ),
    });
  return (
    <>
      <section
        aria-label="Resumo do caixa"
        className="grid items-center gap-6 py-6 lg:grid-cols-[minmax(0,1fr)_1.5fr] lg:gap-14 lg:py-8"
      >
        <div className="min-w-0">
          <button type="button" className="max-w-full text-left" onClick={() => show("Variação nas contas", movements)}>
            <span className="flex items-center gap-1 text-muted-foreground">
              Variação nas contas <ChevronRight size={16} />
            </span>
            <Money
              value={totals.changeCents / 100}
              size={Math.abs(totals.changeCents) >= 10000000 ? "detail" : "hero"}
            />
          </button>
          <p className={cn(muted, "mb-4 mt-2")}>Entradas menos saídas no período. O saldo inicial não está incluído.</p>
          {bars.map(({ label, cents, credit }) => (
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
                <ChevronRight size={16} className="text-muted-foreground" />
              </span>
            </button>
          ))}
        </div>
        <div className="min-w-0 space-y-5">
          {bars.map(({ name, cents, credit }) => (
            <div key={name}>
              <div className="mb-2 flex items-center justify-between gap-2">
                {name} <Money value={cents / 100} className="font-medium" />
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("h-full rounded-full", credit ? "bg-primary" : "bg-muted-foreground")}
                  style={{ width: (100 * cents) / max + "%" }}
                />
              </div>
            </div>
          ))}
          {neutral > 0 && (
            <p className={muted}>
              {formatCurrency(neutral / 100)} entre contas selecionadas. As duas pontas se anulam e aparecem no detalhe.
            </p>
          )}
          {movements.some((row) => row.kind === "transfer" && !neutralized.has(row)) && (
            <p className={muted}>Transferências sem a outra ponta na seleção permanecem nas entradas ou saídas.</p>
          )}
        </div>
      </section>
      {comparison && (
        <button
          type="button"
          className="flex w-full items-center justify-between gap-3 rounded-lg bg-primary-soft p-4 text-left text-primary hover:bg-primary/10"
          onClick={() => open({ title: "Gasto e saídas", body: <Explanation data={data} /> })}
        >
          <span>
            <span className="block font-semibold">
              {difference === 0
                ? "Por que gasto e saídas coincidem?"
                : `Por que saíram ${formatCurrency(Math.abs(difference) / 100)} a ${difference < 0 ? "menos" : "mais"} do que gastei?`}
            </span>
            <span className="mt-1 block text-sm">
              Crédito líquido de {formatCurrency(comparison.cardCents / 100)} e pagamentos de faturas de{" "}
              {formatCurrency(comparison.billCents / 100)}.
              {comparison.residualCents !== 0 &&
                ` Restam ${formatCurrency(Math.abs(comparison.residualCents) / 100)} a conferir.`}
            </span>
          </span>
          <ArrowRight className="shrink-0" size={20} />
        </button>
      )}
    </>
  );
}

function Coverage({ accounts }: Pick<CashFlowData, "accounts">) {
  return (
    <Block title="Cobertura do extrato">
      <p className={cn(muted, "mb-3")}>
        Só entram os movimentos confirmados pelo banco. As origens com PJ, CNPJ ou pessoa jurídica no nome aparecem em
        PJ. As demais ficam em PF.
      </p>
      {!accounts.length && <p className={muted}>Sem extrato nesta seleção.</p>}
      {accounts.map((account) => (
        <div key={account.name} className="space-y-1 border-t py-3 [overflow-wrap:anywhere]">
          <p className="font-medium">
            {account.name} · {account.group.toUpperCase()}
          </p>
          <p className={account.coverage === "synced" ? "text-primary" : "text-warning"}>
            {account.coverage === "synced"
              ? "Período sincronizado"
              : account.coverage === "partial"
                ? "Cobertura parcial"
                : "Sem extrato confirmado"}
          </p>
          {account.from && (
            <p className={muted}>
              Pluggy desde {formatDate(account.from)} ·{" "}
              {account.updated ? `Última atualização em ${formatDate(account.updated)}` : "Sem atualização confirmada"}
            </p>
          )}
          {account.reconnected && <p className={muted}>Conta reconectada. Pode haver lacunas no histórico.</p>}
        </div>
      ))}
    </Block>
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
            · Movimentos confirmados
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
      {data.shared && (
        <p className={cn(muted, "mt-4")}>
          Extratos pessoais ficam fora dos espaços compartilhados. Só aparecem registros que você pode consultar.
        </p>
      )}
      {totals && filter === "all" && !accounts.some((account) => account.group === "pj") && (
        <p className="mt-4 text-sm text-warning">Sem extrato identificado para PJ nesta seleção.</p>
      )}
      {totals && accounts.some((account) => account.coverage !== "synced") && (
        <p className="mt-4 text-sm font-medium text-warning">
          Cobertura parcial · A variação considera apenas o extrato disponível.
        </p>
      )}
      <Summary data={selection} open={setPanel} />
      <div className="grid gap-7 py-7 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-14">
        <div className="min-w-0 space-y-7">
          {totals && (
            <Block title="Movimentações do extrato">
              <Rows rows={movements} open={setPanel} />
            </Block>
          )}
          {pending.length > 0 && (
            <Block title="Aguardando confirmação">
              <p className={cn(muted, "mb-3")}>Movimentos provisórios ou futuros, fora da variação.</p>
              <Rows rows={pending} open={setPanel} />
            </Block>
          )}
          {review.length > 0 && (
            <Block title="A conferir">
              <p className={cn(muted, "mb-3")}>
                Valores registrados sem liquidação comprovada ou com dados incompletos. Ficam fora da variação.
              </p>
              <Rows rows={review} open={setPanel} />
            </Block>
          )}
          {!movements.length && !review.length && !pending.length && (
            <p className={muted}>Nenhum lançamento nesta seleção.</p>
          )}
        </div>
        <Coverage accounts={accounts} />
      </div>
      <DetailPanel title={panel?.title ?? ""} open={!!panel} onOpenChange={(value) => !value && setPanel(null)}>
        {panel?.body}
      </DetailPanel>
    </>
  );
}
