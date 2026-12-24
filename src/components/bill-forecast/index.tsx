"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Money } from "@/components/common/Money";
import { SegmentedControl } from "@/components/common/SegmentedControl";
import { displayDate, monthOf } from "@/components/card-statements/dates";
import type { forecastBills } from "@/lib/bill-forecast";
import { merchantLabel } from "@/lib/merchant-display";

type ForecastProps = {
  cardId: string;
  bills: ReturnType<typeof forecastBills>;
  openDue?: string;
};

type Bill = ForecastProps["bills"][number];
type Layer = Bill["layers"][number];

function EstimateNote({ estimate }: Pick<Bill, "estimate">) {
  return (
    <p className="text-[13px] leading-5 text-muted-foreground">
      {estimate ? (
        <>
          Média de <Money value={estimate.average / 100} /> em compras avulsas nos últimos 3 ciclos completos
          {estimate.recorded !== 0 && (
            <>
              , menos <Money value={estimate.recorded / 100} /> já registrados
            </>
          )}
          .
        </>
      ) : (
        "São necessários 3 ciclos completos para estimar compras novas."
      )}
    </p>
  );
}

function ForecastNote({ bill }: { bill: Bill }) {
  return (
    <p className="text-[13px] text-muted-foreground">
      {bill.byDueDate
        ? "Previsão por vencimento, sem fechamento confirmado."
        : `Fechamento estimado em ${displayDate(bill.closing)}.`}
      {bill.missingInterest && (
        <>
          {" "}
          <span>Juros fora da previsão por falta de taxa ou valor.</span>
        </>
      )}
    </p>
  );
}

function LayerItems({ items }: Pick<Layer, "items">) {
  return (
    <ul className="pb-2">
      {items.map((item, index) => (
        <li key={index} className="flex items-center justify-between gap-3 py-1.5 text-sm">
          <div className="min-w-0">
            <p className="break-words">{merchantLabel(item.description)}</p>
            <p className="text-xs text-muted-foreground">
              {item.date && displayDate(item.date) + " · "}
              {item.estimated ? "Estimativa" : "Registrado"}
            </p>
          </div>
          <Money value={item.cents / 100} />
        </li>
      ))}
    </ul>
  );
}

const summaryStyle = "flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden";
const arrowStyle = "size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180";

function OpenAdditions({ bill }: { bill: Bill }) {
  const additional = bill.layers.filter((group) => group.label !== "Já registrado");
  const commitments = additional.reduce((sum, group) => sum + group.cents, 0);
  const purchases = bill.estimate?.remaining ?? 0;

  return (
    <details className="group border-b pb-3">
      <summary className={summaryStyle + " min-h-11"}>
        <ChevronDown aria-hidden className={arrowStyle} />
        <span>
          {commitments || purchases ? (
            <>
              Nesta fatura de {monthOf(bill.due)}, ainda estão previstos{" "}
              {commitments !== 0 && (
                <>
                  <Money value={commitments / 100} /> em compromissos
                </>
              )}
              {commitments !== 0 && purchases > 0 && " e "}
              {purchases > 0 && (
                <>
                  <Money value={purchases / 100} /> em compras novas (estimativa)
                </>
              )}
              .
            </>
          ) : (
            "Nada previsto além do registrado nesta fatura."
          )}
        </span>
      </summary>
      <div className="mt-3 space-y-2 pl-6">
        {additional.map((group) => (
          <div key={group.label}>
            <h3 className="flex justify-between gap-2 font-medium">
              {group.label}
              <Money value={group.cents / 100} />
            </h3>
            <LayerItems items={group.items} />
          </div>
        ))}
        <EstimateNote estimate={bill.estimate} />
        <ForecastNote bill={bill} />
      </div>
    </details>
  );
}

export function BillForecast({ cardId, bills, openDue }: ForecastProps) {
  const [selected, setSelected] = useState("");
  const open = bills.find(({ due }) => due === openDue);
  const future = openDue ? bills.filter(({ due }) => due > openDue) : bills;
  const key = cardId + ":" + (openDue ?? "") + ":";
  const bill = future.find(({ due }) => selected === key + due) ?? future[0];

  return (
    <section className="space-y-3 text-[15px] md:text-sm">
      {open && <OpenAdditions key={key} bill={open} />}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title">Próximas faturas</h2>
        {future.length > 1 && (
          <SegmentedControl
            label="Vencimento"
            options={future.map(({ due }, index) => {
              const year = due.slice(0, 4);
              const previous = future[index - 1]?.due ?? openDue;
              const changed = previous && year !== previous.slice(0, 4);
              return { label: monthOf(due).slice(0, 3) + (changed ? " " + year : ""), value: due };
            })}
            value={bill.due}
            onChange={(due) => setSelected(key + due)}
          />
        )}
      </header>
      {!bill && !open && <p>Sem ciclo de fechamento disponível para este cartão.</p>}
      {bill && (
        <div
          key={key + bill.due}
          className={openDue ? "space-y-3" : "grid gap-5 md:grid-cols-[minmax(300px,1fr)_1.6fr] md:gap-14"}
        >
          <div className="space-y-1">
            <p>Vencimento previsto em {displayDate(bill.due)}</p>
            <ForecastNote bill={bill} />
            <div className="flex flex-wrap items-baseline justify-between gap-1 pt-2 font-semibold">
              <h3>Já comprometido</h3>
              {bill.committedCents == null ? (
                <span className="font-normal text-muted-foreground">Sem compromissos identificados</span>
              ) : (
                <Money value={bill.committedCents / 100} />
              )}
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-1">
              <h3>Compras novas, estimativa</h3>
              {bill.estimate && <Money value={bill.estimate.remaining / 100} />}
            </div>
            <EstimateNote estimate={bill.estimate} />
          </div>
          {!!bill.layers.length && (
            <div>
              <h3 className={openDue ? "sr-only" : "pb-2 font-semibold"}>Compromissos da fatura</h3>
              {bill.layers.map((group) => (
                <details className="group border-t" key={group.label}>
                  <summary className={summaryStyle + " min-h-11 font-medium"}>
                    <ChevronDown aria-hidden className={arrowStyle} />
                    <span className="mr-auto">
                      {group.label}
                      {group.items.some((item) => item.estimated) && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {group.items.every((item) => item.estimated) ? "Estimativa" : "Inclui estimativa"}
                        </span>
                      )}
                    </span>
                    <Money value={group.cents / 100} />
                  </summary>
                  <div className="pl-6">
                    <LayerItems items={group.items} />
                  </div>
                </details>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
