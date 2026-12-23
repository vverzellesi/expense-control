"use client";

import { useState } from "react";
import Link from "next/link";
import { ComparisonBar, Money, SegmentedControl, monthName } from "@/components/common";
import { composeBill, itemType, type BillInput } from "@/lib/bill-composition";

import type { CardStatementsResponse, StatementItem } from "@/lib/card-statements/types";
import { displayDate } from "@/components/card-statements/dates";
import { stripInstallmentMarker } from "@/lib/merchant-normalizer";

const labels = {
  current: "Compras novas",
  inheritedInstallments: "Parcelas herdadas",
  fixed: "Recorrentes",
  debtCost: "Encargos",
  unknown: "Sem tipo identificado",
  advance: "Antecipações",
  payment: "Pagamentos no cartão",
  previous: "Saldo anterior",
  refund: "Estornos sem vínculo",
  credit: "Outros créditos",
};
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const title = "text-[15px] font-semibold leading-5";
const note = "text-[13px] leading-[18px] text-muted-foreground";

export function Item({ item, by }: { item: StatementItem; by?: "type" | "category" }) {
  const [year, month] = item.date?.split("-").map(Number) ?? [];
  const calendar = month && item.kind !== "payment" && item.kind !== "previous" && item.kind !== "advance";
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-t py-3">
      <div className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
        <div className="font-medium">
          {item.installment ? stripInstallmentMarker(item.description) : item.description}
        </div>
        <div className="mt-1 text-[13px] text-muted-foreground">
          {item.date && displayDate(item.date) + " · "}
          {by === "type" ? item.category || "Sem categoria" : labels[itemType(item)]}
          {item.pending && " · Pendente"}
        </div>
        {item.outsideCycle && <p className="text-xs text-warning">Antes do início previsto</p>}
        {!!calendar && !!month && (
          <Link
            className="inline-block py-1 text-[13px] font-medium text-primary hover:underline"
            href={`/dashboard?month=${month}&year=${year}`}
            prefetch={false}
          >
            Ver {monthName({ month })} de {year} no calendário
          </Link>
        )}
      </div>
      <div className="text-right">
        <Money className="font-medium" value={item.cents / 100} />
        {item.installment && (
          <p className="text-xs text-muted-foreground">
            Parcela {item.installment.current}/{item.installment.total}
          </p>
        )}
      </div>
    </li>
  );
}

export function BillItems({ items }: { items: StatementItem[] }) {
  const [by, setBy] = useState<"type" | "category">("type");
  const groups = new Map<string, StatementItem[]>();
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
          <ul>
            {rows.map((item, index) => (
              <Item key={item.id ?? index} item={item} by={by} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export function BillComposition({
  bill,
  previous,
}: {
  bill: BillInput;
  previous?: CardStatementsResponse["previous"];
}) {
  const { parts, installments } = composeBill(bill, previous);

  const max = Math.max(0, ...parts.flatMap((p) => [p.cents, p.previousCents ?? 0]));
  const { ending, releasedCents, continuingCents } = installments;
  return (
    <section aria-label="Raio-X da fatura" className="tabular-nums">
      <h2 className="section-title">Composição da fatura</h2>
      {previous && (
        <p className={`${note} mt-2`}>
          <span className="mr-2 inline-block h-3 w-0.5 bg-foreground/55 align-middle" />
          Fatura anterior · Variação por tipo{previous.partial ? " (parcial)" : ""}
        </p>
      )}
      <ul className="mt-3">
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
      {bill.items.some((item) => item.installment) && (
        <div className="mt-4 border-t pt-4">
          <h3 className={title}>Compras que terminam nesta fatura</h3>
          <p className="mt-2">
            {ending ? (
              <>
                {ending} {ending === 1 ? "compra libera" : "compras liberam"}{" "}
                <Money value={releasedCents / 100} />.
              </>
            ) : (
              "Nenhuma compra termina neste ciclo."
            )}
          </p>
          <p className={note}>
            As parcelas que continuam somam <Money value={continuingCents / 100} />, a base mínima estimada da
            próxima fatura.
          </p>
          <Link
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
            href={`/compromissos?ver=parcelas&mes=${bill.dueDate.slice(0, 7)}`}
          >
            Ver evolução das parcelas →
          </Link>
        </div>
      )}
    </section>
  );
}
