"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Money } from "@/components/common/Money";
import { SegmentedControl } from "@/components/common/SegmentedControl";
import { displayDate, monthOf } from "@/components/card-statements/dates";
import type { forecastBills } from "@/lib/bill-forecast";

type ForecastProps = {
  cardId: string;
  bills: ReturnType<typeof forecastBills>;
};

export function BillForecast({ cardId, bills }: ForecastProps) {
  const [selected, setSelected] = useState("");
  const bill = bills.find(({ due }) => selected === cardId + ":" + due) ?? bills[0];
  const estimate = bill?.estimate;

  return (
    <section className="border-t pt-6 space-y-5 text-[15px] md:text-sm">
      <header className="flex flex-col gap-4 border-b pb-5 md:flex-row md:items-center md:justify-between">
        <h2 className="section-title">Próximas faturas</h2>
        {bills.length > 1 && (
          <SegmentedControl
            label="Vencimento"
            options={bills.map(({ due }, index) => {
              const year = due.slice(0, 4);
              const changed = index > 0 && year !== bills[index - 1].due.slice(0, 4);
              return { label: monthOf(due).slice(0, 3) + (changed ? " " + year : ""), value: due };
            })}
            value={bill.due}
            onChange={(due) => setSelected(cardId + ":" + due)}
            className="shrink-0"
          />
        )}
      </header>
      {!bill ? (
        <p>Sem ciclo de fechamento disponível para este cartão.</p>
      ) : (
        <div
          key={cardId + ":" + bill.due}
          className="grid gap-5 md:grid-cols-[minmax(300px,1fr)_1.6fr] md:gap-14"
        >
          <div>
            <p className="text-muted-foreground">Já comprometido</p>
            {bill.committedCents == null ? (
              <p className="my-2 font-medium">Sem compromissos identificados</p>
            ) : (
              <Money size="detail" value={bill.committedCents / 100} />
            )}
            <p className="mt-2 text-sm">Vencimento previsto em {displayDate(bill.due)}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {bill.byDueDate
                ? "Previsão por vencimento, sem fechamento confirmado."
                : `Projeção por vencimento, com fechamento estimado em ${displayDate(bill.closing)}.`}
            </p>
            <div className="mt-5 space-y-1 border-t pt-4">
              <h3 className="text-[15px] font-semibold">Compras novas, estimativa</h3>
              {estimate ? (
                <>
                  <Money value={estimate.remaining / 100} size="detail" />
                  <p className="text-[13px] leading-5 text-muted-foreground">
                    Média de <Money value={estimate.average / 100} /> em compras avulsas nos últimos 3 ciclos
                    completos
                    {estimate.recorded !== 0 && (
                      <>
                        , menos <Money value={estimate.recorded / 100} /> já registrados
                      </>
                    )}
                    .
                  </p>
                </>
              ) : (
                <p className="text-[13px] text-muted-foreground">
                  São necessários 3 ciclos completos para estimar.
                </p>
              )}
            </div>
          </div>
          {!!bill.layers.length && (
            <div>
              <div className="flex items-baseline justify-between pb-3">
                <h3 className="text-[15px] font-semibold">Compromissos da fatura</h3>
                <span className="text-xs text-muted-foreground">Valor (R$)</span>
              </div>
              {bill.layers.map((group) => (
                <details className="group border-t" key={group.label}>
                  <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 font-medium md:min-h-12 [&::-webkit-details-marker]:hidden">
                    <ChevronDown
                      aria-hidden
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    />
                    <span className="mr-auto">
                      {group.label}
                      {group.items.some((item) => item.estimated) && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {group.items.every((item) => item.estimated) ? "Estimativa" : "Inclui estimativa"}
                        </span>
                      )}
                    </span>
                    <Money value={group.cents / 100} currency={false} />
                  </summary>
                  <ul className="pb-3 pl-6">
                    {group.items.map((item, index) => (
                      <li key={index} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="truncate" title={item.description}>
                            {item.description}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {item.date && displayDate(item.date) + " · "}
                            {item.estimated ? "Estimativa" : "Registrado"}
                          </p>
                        </div>
                        <Money value={item.cents / 100} currency={false} />
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
              {bill.missingInterest && (
                <p className="text-[13px] text-muted-foreground">
                  Juros fora da previsão por falta de taxa ou valor.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
