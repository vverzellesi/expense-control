"use client";

import { useState } from "react";
import Link from "next/link";
import { CategoryIcon, DetailPanel, Money, SegmentedControl, monthName } from "@/components/common";
import { groupItems, itemType, type BillRow } from "@/lib/bill-composition";
import type { CardStatement } from "@/lib/card-statements/types";
import { displayDate, monthOf } from "@/components/card-statements/dates";
import { isUnnamedCardPurchase, merchantLabel } from "@/lib/merchant-display";
import { stripInstallmentMarker } from "@/lib/merchant-normalizer";
import { labels } from "./labels";

// A parcela aparece na coluna própria. merchantLabel preserva textos digitados com minúsculas.
const nameOf = (item: BillRow) =>
  item.installment ? stripInstallmentMarker(merchantLabel(item.description)) : merchantLabel(item.description);

/** Cada grupo abre com os maiores lançamentos. O resto fica a um toque. */
export const GROUP_PREVIEW = 8;

function Row({ item, by, select }: { item: BillRow; by: "type" | "category"; select: () => void }) {
  const date = item.date && Number(item.date.slice(-2)) + " " + monthOf(item.date).slice(0, 3);
  return (
    <li>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={select}
        className="row-interactive grid w-full min-h-[60px] border-t grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-x-1 text-left text-[15px] leading-5 lg:h-[42px] lg:min-h-0 lg:grid-cols-[28px_minmax(0,1fr)_22%_76px_132px] lg:text-sm"
      >
        <CategoryIcon name={item.category} className="row-span-2 lg:row-span-1" />
        <span className="truncate self-end font-medium lg:self-center">
          {nameOf(item)}
        </span>
        <span className="col-start-2 row-start-2 truncate self-start text-xs text-muted-foreground lg:col-auto lg:row-auto lg:self-center lg:text-[13px]">
          {by === "type" ? item.category || "Sem categoria" : labels[itemType(item)]}
        </span>
        <span className="col-start-3 row-start-2 self-start text-right text-xs tabular-nums text-muted-foreground lg:col-auto lg:row-auto lg:self-center lg:text-[13px]">
          {date}
        </span>
        <Money
          className="col-start-3 row-start-1 self-end text-right font-medium lg:col-auto lg:row-auto lg:self-center"
          value={item.cents / 100}
        />
      </button>
    </li>
  );
}

function Detail({ item, bill, excluded }: { item: BillRow; bill: CardStatement; excluded: boolean }) {
  const [year, month] = item.date?.split("-").map(Number) ?? [];
  const calendar = item.date && !["payment", "advance", "previous"].includes(item.kind);
  const purchase = item.kind === "purchase" || item.kind === "installment";
  const status = excluded
    ? "Fora da estimativa"
    : item.kind === "difference"
      ? "Sem identificação"
      : item.pending
        ? "Pendente"
        : bill.source === "bank"
          ? "Na fatura do banco"
          : "Registrado";
  const link = "inline-flex min-h-11 items-center font-medium text-primary hover:underline";
  const [paidYear, paidMonth] = bill.paidDate?.split("-").map(Number) ?? [];
  return (
    <div className="space-y-5 text-sm">
      <Money size="detail" value={item.cents / 100} />
      {isUnnamedCardPurchase(item.description) && item.pending && (
        <p>O banco ainda não informou o nome do estabelecimento.</p>
      )}
      <dl className="divide-y">
        {[
          ["Situação", status],
          ["Tipo", labels[itemType(item)]],
          ["Categoria", item.category || "Sem categoria"],
          ["Data", item.date && displayDate(item.date) + " de " + year],
          ["Parcela", item.installment && item.installment.current + "/" + item.installment.total],
          ["Descrição original", nameOf(item) !== item.description ? item.description : null],
        ].map(
          ([label, value]) =>
            value && (
              <div key={label} className="flex justify-between gap-3 py-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="break-words text-right font-medium">{value}</dd>
              </div>
            )
        )}
      </dl>
      {item.outsideCycle && (
        <p>
          Antes do início previsto. A pendência veio após a última compra da fatura fechada e pode indicar uma
          mudança no corte.
        </p>
      )}
      {item.kind === "difference" && (
        <p>
          O total informado pelo banco difere da soma dos itens disponíveis. Não há lançamento que explique
          essa diferença.
        </p>
      )}
      {calendar && (
        <div className="space-y-2 border-t pt-4">
          {purchase && <h3 className="section-title">Acompanhar compra</h3>}
          <p>
            {bill.source === "bank" ? "Fatura" : "Previsão da fatura"} com vencimento em{" "}
            {displayDate(bill.dueDate)}.
          </p>
          <Link className={link} href={`/dashboard?month=${month}&year=${year}`} prefetch={false}>
            Ver {monthName({ month })} de {year} no calendário
          </Link>
          {purchase &&
            (bill.paidDate && bill.paidCents !== null ? (
              <div>
                <p>
                  Pagamento {bill.status === "partial" ? "parcial " : ""}da fatura de{" "}
                  <Money value={bill.paidCents / 100} /> em {displayDate(bill.paidDate)}.
                </p>
                <Link className={link} href={`/caixa?month=${paidMonth}&year=${paidYear}`} prefetch={false}>
                  Ver débito no caixa
                </Link>
              </div>
            ) : (
              <p className="text-muted-foreground">Pagamento da fatura sem confirmação.</p>
            ))}
        </div>
      )}
    </div>
  );
}

export function BillItems({ bill, groups }: { bill: CardStatement; groups: ReturnType<typeof groupItems> }) {
  const [by, setBy] = useState<"type" | "category">("type");
  const [selected, setSelected] = useState<BillRow | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const rows = by === "type" ? groups : groupItems(bill, by);
  const row = (item: BillRow, index: number) => (
    <Row key={item.id ?? index} item={item} by={by} select={() => setSelected(item)} />
  );
  return (
    <section className="border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title">Lançamentos ({bill.items.length + (bill.differenceCents ? 1 : 0)})</h2>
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
      {rows.map(({ key, items, cents }) => {
        const id = by + ":" + key;
        const all = expanded.has(id) || items.length <= GROUP_PREVIEW;
        const name = by === "type" ? labels[itemType(items[0])] : key;
        return (
          <div key={key} className="mt-4">
            <h3 className="flex justify-between gap-3 pb-2 text-[13px] font-medium text-muted-foreground">
              <span className="truncate">{name}</span>
              {items.length > 1 && <Money value={cents / 100} />}
            </h3>
            {/* Os itens já vêm do maior para o menor valor. */}
            <ul>{(all ? items : items.slice(0, GROUP_PREVIEW)).map(row)}</ul>
            {items.length > GROUP_PREVIEW && (
              <button
                type="button"
                aria-expanded={all}
                onClick={() => setExpanded((current) => {
                  const next = new Set(current);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })}
                className="flex min-h-11 w-full items-center border-t text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {all ? "Ver menos" : `Ver todos (${items.length})`}
              </button>
            )}
          </div>
        );
      })}
      {!!bill.excluded?.length && (
        <details className="mt-4">
          <summary className="cursor-pointer py-3 font-medium text-primary">
            Fora da estimativa ({bill.excluded.length})
          </summary>
          <p className="mb-3 text-muted-foreground">
            Não há vínculo de pagamento ou saldo anterior com este ciclo.
          </p>
          <ul>{bill.excluded.map(row)}</ul>
        </details>
      )}
      <DetailPanel
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected ? nameOf(selected) : "Lançamento"}
      >
        {selected && (
          <Detail item={selected} bill={bill} excluded={!!bill.excluded?.some((item) => item === selected)} />
        )}
      </DetailPanel>
    </section>
  );
}
