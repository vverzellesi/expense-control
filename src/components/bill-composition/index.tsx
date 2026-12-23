"use client";

import { useState } from "react";
import Link from "next/link";
import { ComparisonBar, List, ListRow, Money, SegmentedControl } from "@/components/common";
import { composeBill, itemType, type BillInput, type BillItem } from "@/lib/bill-composition";

const labels = {
  current: "Compras novas",
  inheritedInstallments: "Parcelas herdadas",
  fixed: "Recorrentes",
  debtCost: "Encargos",
  balance: "Saldo anterior",
  refund: "Estornos sem vínculo",
  credit: "Outros créditos",
};
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const title = "text-[15px] font-semibold leading-5";
const note = "text-[13px] leading-[18px] text-muted-foreground";

function Items({ items }: { items: readonly BillItem[] }) {
  const [by, setBy] = useState<"type" | "category">("type");
  const groups = new Map<string, BillItem[]>();
  for (const item of items) {
    const key = by === "type" ? labels[itemType(item)] : item.category || "Sem categoria";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  return (
    <section className="mt-8 border-t pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className={title}>Lançamentos ({items.length})</h3>
        <SegmentedControl
          label="Agrupar lançamentos"
          value={by}
          onChange={setBy}
          options={[
            { value: "type", label: "Por tipo" },
            { value: "category", label: "Por categoria" },
          ]}
        />
      </div>
      {Array.from(groups, ([name, rows]) => (
        <div key={name} className="mt-5">
          <h4 className="flex justify-between gap-3 pb-2 text-sm font-semibold">
            <span className="truncate">{name}</span>
            <Money value={rows.reduce((sum, row) => sum + row.cents, 0) / 100} />
          </h4>
          <List>
            {rows.map((item) => {
              const part = item.kind === "expense" && item.installment;
              const type = labels[itemType(item)];
              return (
                <ListRow
                  key={item.id}
                  title={item.description}
                  description={[
                    item.kind === "refund" && item.originalSegment && "Estorno",
                    type,
                    by === "type" && (item.category || "Sem categoria"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  value={<Money value={item.cents / 100} />}
                  valueDescription={part && `Parcela ${part.current}/${part.total}`}
                />
              );
            })}
          </List>
        </div>
      ))}
    </section>
  );
}

export function BillComposition({ bill, previous }: { bill: BillInput; previous?: BillInput }) {
  const { amounts, totalCents, parts, installments, unexplainedCents, prior } = composeBill(bill, previous);
  if (totalCents === null) return <p className={note}>Composição indisponível para esta fatura.</p>;

  const max = Math.max(0, ...parts.flatMap((p) => [p.cents, p.previousCents ?? 0]));
  const { ending, releasedCents, continuingCents } = installments;
  return (
    <section aria-label="Raio-X da fatura" className="tabular-nums">
      <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:gap-14">
        <div>
          <h3 className={title}>Composição da fatura</h3>
          {bill.items.length ? (
            <>
              <p className={`${note} mb-3 mt-2`}>
                {prior ? (
                  <>
                    <span className="mr-2 inline-block h-3 w-0.5 bg-foreground/55 align-middle" />
                    Fatura anterior · Variação por tipo
                    {prior.unexplainedCents === null
                      ? " (estimativa)"
                      : prior.unexplainedCents !== 0
                        ? " (parcial)"
                        : ""}
                  </>
                ) : (
                  "Sem fatura anterior detalhada para comparar."
                )}
              </p>
              <ul>
                {parts.map(({ segment, cents, share, previousCents, differenceCents }) => (
                  <li key={segment} className="flex items-center gap-5 border-t py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className="font-medium">{labels[segment]}</span>
                        <span className={note}>{share === null ? "—" : percent.format(share)}</span>
                      </div>
                      <ComparisonBar value={cents} previous={previousCents} max={max} />
                    </div>
                    <div className="w-28 text-right font-medium md:w-32">
                      <Money value={cents / 100} />
                      {differenceCents !== null && (
                        <div className="text-xs font-normal text-muted-foreground">
                          <Money value={differenceCents / 100} sign="always" />
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className={`${note} mt-2`}>O banco informou apenas o total.</p>
          )}
          <List>
            {(["balance", "refund", "credit"] as const).map(
              (key) =>
                amounts[key] !== 0 && (
                  <ListRow key={key} title={labels[key]} value={<Money value={amounts[key] / 100} />} />
                )
            )}
            {!!unexplainedCents && (
              <ListRow
                title="Sem detalhe"
                description="Diferença entre o banco e os itens"
                value={<Money value={unexplainedCents / 100} />}
              />
            )}
            <ListRow
              title={bill.bankTotalCents === null ? "Total estimado" : "Total do banco"}
              value={<Money value={totalCents / 100} className="font-semibold" />}
            />
          </List>
        </div>
        {bill.items.length > 0 && (
          <div>
            <h3 className={title}>Parcelas da próxima fatura</h3>
            <p className={`${note} mt-4`}>Base mínima estimada</p>
            <Money value={continuingCents / 100} size="detail" />
            <p className={`${note} mb-4 mt-1`}>Inclui apenas parcelas que continuam, pelo valor atual.</p>
            <List>
              <ListRow title="Séries que terminam agora" value={String(ending)} />
              <ListRow title="Valor liberado" value={<Money value={releasedCents / 100} />} />
            </List>
            <Link
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
              href={`/compromissos?ver=parcelas&mes=${bill.dueDate.slice(0, 7)}`}
            >
              Ver evolução das parcelas →
            </Link>
          </div>
        )}
      </div>
      {bill.items.length > 0 && <Items items={bill.items} />}
    </section>
  );
}
