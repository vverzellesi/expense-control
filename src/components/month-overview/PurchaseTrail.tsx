"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Route } from "lucide-react";
import { DetailPanel, Money, type MonthValue } from "@/components/common";
import { useApi, useApiCache } from "@/hooks/useApi";
import type { PurchaseTrailItem } from "@/lib/card-statements/trail";
import { merchantLabel } from "@/lib/merchant-display";
import { monthQuery } from "./view";

type Purchases = PurchaseTrailItem[];
const shortDate = (date: string) => date.split("-").reverse().join("/");
function periodOf(date: string) {
  const [year, month] = date.split("-").map(Number);
  return monthQuery({ month, year });
}

export function PurchaseTrail({ period }: { period: MonthValue }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Purchases[number] | null>(null);
  const cache = useApiCache();
  const { data, loading, failed, retry } = useApi<Purchases>(
    open ? "/api/purchase-trail?" + monthQuery(period) : null, cache
  );
  const link = "inline-flex min-h-11 items-center font-medium text-primary hover:underline";
  return (
    <>
      <button
        type="button"
        className="flex w-full items-center gap-3 border-b py-4 text-left hover:text-primary"
        onClick={() => { setSelected(null); setOpen(true); }}
      >
        <Route className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <span className="flex-1">
          <span className="block font-medium">Acompanhar uma compra</span>
          <span className="text-[13px] text-muted-foreground">Veja quando entrou na fatura e saiu da conta.</span>
        </span>
        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
      </button>
      <DetailPanel open={open} onOpenChange={setOpen} title="Acompanhar uma compra"
        description="Compras do mês com fatura identificada pelo banco.">
        {loading && <p role="status">Consultando faturas…</p>}
        {failed && <button className={link} onClick={retry}>Tentar novamente</button>}
        {data?.length === 0 && <p>Nenhuma compra com fatura confirmada neste mês. Compras em aberto ou sem documento continuam no calendário.</p>}
        {selected ? (
          <div className="divide-y">
            <div className="py-4">
              <p className="text-muted-foreground">{shortDate(selected.date)} · Gasto do mês</p>
              <p className="my-1 break-words">{merchantLabel(selected.description)}</p>
              {merchantLabel(selected.description) !== selected.description && (
                <p className="mb-1 break-words text-xs text-muted-foreground">No banco: {selected.description}</p>
              )}
              <Money value={selected.amount} size="detail" />
            </div>
            <div className="py-4">
              <p className="text-muted-foreground">{selected.origin} · Vencimento em {shortDate(selected.dueDate)}</p>
              <p>Fatura de <Money value={selected.billTotal} /> com a compra incluída.</p>
              <Link className={link} href={"/bills?" + periodOf(selected.dueDate) + "&origin=" + encodeURIComponent(selected.origin)}>
                Ver fatura
              </Link>
            </div>
            <div className="py-4">
              {selected.paidDate && selected.paidAmount !== null ? (
                <>
                  <p className="text-muted-foreground">{shortDate(selected.paidDate)} · Débito na conta</p>
                  <p>Pagamento da fatura de <Money value={selected.paidAmount} />. A compra não conta de novo como gasto.</p>
                  <Link className={link} href={"/caixa?" + periodOf(selected.paidDate)}>Ver fluxo de caixa</Link>
                </>
              ) : <p>Pagamento sem confirmação</p>}
            </div>
            <button type="button" className={link} onClick={() => setSelected(null)}>Ver outras compras</button>
          </div>
        ) : data?.map((item) => (
          <button key={item.id} className="flex w-full items-center gap-2 border-b py-3 text-left hover:text-primary"
            onClick={() => setSelected(item)}>
            <span className="min-w-0 flex-1">
              <span className="block truncate" title={item.description}>{merchantLabel(item.description)}</span>
              <span className="text-xs text-muted-foreground">{shortDate(item.date)} · {item.origin}</span>
            </span>
            <Money value={item.amount} />
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        ))}
      </DetailPanel>
    </>
  );
}
