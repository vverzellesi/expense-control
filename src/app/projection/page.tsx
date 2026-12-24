"use client";

import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { EmptyState, List, ListRow, Money, SegmentedControl, monthName, type MonthValue } from "@/components/common";
import { balanceSentence, dayToDayNote, endText, FIXED_RULE, incomeNote, lookalikeRows, monthText } from "@/components/projection/view";
import { Button } from "@/components/ui/button";
import { merchantLabel } from "@/lib/merchant-display";
import { stripInstallmentMarker } from "@/lib/merchant-normalizer";
import { cn } from "@/lib/utils";
import type { MonthProjection, ProjectionResponse } from "@/types";

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default function ProjectionPage() {
  const [data, setData] = useState<ProjectionResponse | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [months, setMonths] = useState<6 | 12>(6);

  const load = useCallback(async (count: number) => {
    setHasFailed(false);
    try {
      // O mês atual vem junto e fica à parte: pedimos um a mais para mostrar todos os estimados.
      const response = await fetch(`/api/projection?months=${count + 1}`);
      if (!response.ok) throw new Error();
      setData(await response.json());
    } catch {
      setHasFailed(true);
    }
  }, []);

  useEffect(() => {
    load(months);
  }, [load, months]);

  const current = data?.months.find((month) => month.isCurrentMonth);
  const estimated = data?.months.filter((month) => !month.isCurrentMonth) ?? [];
  const next = estimated[0];

  return (
    <div>
      <header className="mb-2 flex min-h-14 items-center justify-between gap-3 md:mb-4">
        <h1 className="page-title">Projeção</h1>
        <SegmentedControl
          label="Período da projeção"
          options={[
            { value: "6", label: "6 meses" },
            { value: "12", label: "12 meses" },
          ]}
          value={String(months)}
          onChange={(value) => setMonths(value === "12" ? 12 : 6)}
        />
      </header>

      {!data || !current || !next ? (
        hasFailed ? (
          <div role="alert">
            <EmptyState
              title="Não foi possível carregar a projeção"
              description="Confira a conexão e tente de novo. Seus dados não foram alterados."
              action={<Button variant="outline" className="min-h-11 md:min-h-9" onClick={() => load(months)}>Tentar de novo</Button>}
            />
          </div>
        ) : (
          <LoadingState />
        )
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-8 lg:grid-cols-[336px_minmax(0,1fr)]">
            <Hero data={data} month={next} current={current} />
            <MonthTable data={data} months={estimated} />
          </div>

          <div className="mt-9 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Ends data={data} current={current} />
            <CurrentMonth month={current} />
          </div>

          <Notes data={data} current={current} />
        </>
      )}
    </div>
  );
}

function Hero({ data, month, current }: { data: ProjectionResponse; month: MonthProjection; current: MonthValue }) {
  const name = monthText(month, current);
  const hasEstimate = data.estimate.dayToDay.amount !== null;
  return (
    <section aria-label={`Sobra estimada em ${name}`} className="min-w-0">
      <p className="text-muted-foreground">
        {hasEstimate ? `Sobra estimada em ${name}` : `Sobra em ${name}, sem o dia a dia`}
      </p>
      <p className="mb-1.5 mt-0.5 md:mb-2.5 md:mt-1">
        <Money value={month.projectedBalance} size="hero" />
      </p>
      {month.isNegative && (
        <p className="mb-2 font-medium text-warning">Os gastos previstos passam a renda.</p>
      )}
      <p className="text-pretty leading-[21px] text-muted-foreground">{balanceSentence(month, data.estimate)}</p>
      <p className="mt-3 text-pretty text-[13px] leading-[18px] text-muted-foreground">{dayToDayNote(data.estimate, current)}</p>
      {data.estimate.income.source !== "recurring" && (
        <p className="mt-2 text-pretty text-[13px] leading-[18px] text-muted-foreground">{incomeNote(data.estimate)}</p>
      )}
    </section>
  );
}

function MonthTable({ data, months }: { data: ProjectionResponse; months: MonthProjection[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const hasEstimate = data.estimate.dayToDay.amount !== null;
  const head = "py-2 text-right text-[13px] font-normal text-muted-foreground";
  const cell = "py-2 text-right tabular-nums";

  return (
    <section aria-labelledby="mes-a-mes" className="min-w-0">
      <h2 id="mes-a-mes" className="section-title mb-1.5 flex h-7 items-center">Mês a mês</h2>
      <table className="w-full border-collapse text-[15px] md:text-sm">
        <thead>
          <tr className="border-t">
            <th scope="col" className={cn(head, "text-left")}>Mês</th>
            <th scope="col" className={cn(head, "hidden md:table-cell")}>Renda</th>
            <th scope="col" className={cn(head, "hidden md:table-cell")}>Fixas</th>
            <th scope="col" className={cn(head, "hidden md:table-cell")}>Parcelas</th>
            {hasEstimate && <th scope="col" className={cn(head, "hidden md:table-cell")}>Dia a dia</th>}
            <th scope="col" className={head}>Sobra (R$)</th>
          </tr>
        </thead>
        <tbody>
          {months.map((month) => {
            const key = `${month.year}-${month.month}`;
            const isOpen = open === key;
            const name = capitalize(monthName(month));
            return (
              <Fragment key={key}>
                <tr className="border-t">
                  <th scope="row" className="py-0 text-left font-normal">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`detalhe-${key}`}
                      onClick={() => setOpen(isOpen ? null : key)}
                      className="row-interactive flex min-h-14 w-full items-center gap-1.5 rounded-sm py-2 text-left md:min-h-11"
                    >
                      <ChevronRight
                        aria-hidden="true"
                        className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")}
                      />
                      <span className="min-w-0">
                        <span className="block font-medium">
                          {name}
                          {month.month === 1 && <span className="font-normal text-muted-foreground"> {month.year}</span>}
                        </span>
                        <span className="block text-xs text-muted-foreground md:hidden">
                          Gastos <Money value={month.totalExpenses} currency={false} /> · renda <Money value={month.totalIncome} currency={false} />
                        </span>
                      </span>
                    </button>
                  </th>
                  <td className={cn(cell, "hidden md:table-cell")}><Money value={month.totalIncome} currency={false} /></td>
                  <td className={cn(cell, "hidden md:table-cell")}><Money value={month.recurringExpenses} currency={false} /></td>
                  <td className={cn(cell, "hidden md:table-cell")}><Money value={month.installmentsTotal} currency={false} /></td>
                  {hasEstimate && (
                    <td className={cn(cell, "hidden md:table-cell")}><Money value={month.dayToDayEstimate} currency={false} /></td>
                  )}
                  <td className={cn(cell, "font-medium")}>
                    <Money value={month.projectedBalance} currency={false} />
                    {month.isNegative && <span className="block text-xs font-medium text-warning">Falta</span>}
                  </td>
                </tr>
                {isOpen && (
                  <tr id={`detalhe-${key}`}>
                    <td colSpan={hasEstimate ? 6 : 5} className="pb-4 pl-6">
                      <MonthDetail month={month} hasEstimate={hasEstimate} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function MonthDetail({ month, hasEstimate }: { month: MonthProjection; hasEstimate: boolean }) {
  const fixed = month.recurringItems.filter((item) => item.type === "EXPENSE");
  const incomes = month.recurringItems.filter((item) => item.type === "INCOME");
  return (
    <div className="space-y-4 text-[13px] md:text-sm">
      <DetailGroup title="Renda" total={month.totalIncome}>
        {incomes.length > 0
          ? incomes.map((item, index) => (
              <DetailLine key={index} label={merchantLabel(item.description)} note={item.estimate} value={item.amount} />
            ))
          : month.totalIncome > 0 && <DetailLine label="Mediana das receitas fixas" value={month.totalIncome} />}
      </DetailGroup>
      <DetailGroup title="Fixas" total={month.recurringExpenses}>
        {fixed.map((item, index) => (
          <DetailLine key={index} label={merchantLabel(item.description)} note={item.estimate} value={item.amount} />
        ))}
      </DetailGroup>
      {month.installments.length > 0 && (
        <DetailGroup title="Parcelas" total={month.installmentsTotal}>
          {month.installments.map((item, index) => (
            <DetailLine
              key={index}
              label={`${merchantLabel(stripInstallmentMarker(item.description))} · ${item.currentInstallment} de ${item.totalInstallments}`}
              value={item.amount}
            />
          ))}
        </DetailGroup>
      )}
      {hasEstimate && <DetailGroup title="Dia a dia, estimativa" total={month.dayToDayEstimate} />}
    </div>
  );
}

function DetailGroup({ title, total, children }: { title: string; total: number; children?: ReactNode }) {
  return (
    <div>
      <p className="flex justify-between gap-4 font-medium">
        <span>{title}</span>
        <Money value={total} currency={false} />
      </p>
      {children && <ul className="mt-1 space-y-0.5 text-muted-foreground">{children}</ul>}
    </div>
  );
}

function DetailLine({ label, note, value }: { label: string; note?: string; value: number }) {
  return (
    <li className="flex justify-between gap-4">
      <span className="min-w-0">
        <span className="block truncate" title={label}>{label}</span>
        {note && <span className="block text-xs">{note}</span>}
      </span>
      <Money value={value} currency={false} />
    </li>
  );
}

function Ends({ data, current }: { data: ProjectionResponse; current: MonthValue }) {
  return (
    <section aria-labelledby="terminam" className="min-w-0">
      <h2 id="terminam" className="section-title mb-1.5 flex h-7 items-center">Parcelamentos que terminam</h2>
      {data.installmentEnds.length > 0 ? (
        <List>
          {data.installmentEnds.map((end, index) => (
            <ListRow
              key={`${end.description}-${end.year}-${end.month}-${index}`}
              title={merchantLabel(end.description)}
              description={endText(end, current)}
              value={<Money value={end.amount} currency={false} />}
              valueDescription="por mês"
            />
          ))}
        </List>
      ) : (
        <p className="border-t py-3 text-muted-foreground">Nenhum parcelamento termina no período.</p>
      )}
    </section>
  );
}

function CurrentMonth({ month }: { month: MonthProjection }) {
  const name = monthName(month);
  return (
    <section aria-labelledby="mes-atual" className="min-w-0">
      <h2 id="mes-atual" className="section-title mb-1.5 flex h-7 items-center">
        {capitalize(name)}, com o que já foi lançado
      </h2>
      <dl>
        <Fact label="Entrou" value={month.actualIncome} />
        <Fact label="Saiu" value={month.actualExpenses} />
        {month.recurringIncome > 0 && <Fact label="Receitas fixas que ainda entram" value={month.recurringIncome} />}
        <Fact label="Fixas que ainda vencem" value={month.recurringExpenses} />
        <Fact strong label={`Resultado de ${name}`} value={month.projectedBalance} />
      </dl>
      <p className="mt-2 text-pretty text-[13px] leading-[18px] text-muted-foreground">
        O mês atual não é estimado. Ele soma o que já foi lançado e as fixas que ainda não apareceram. O dia a dia do resto do mês não entra.
      </p>
    </section>
  );
}

function Fact({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4 border-t py-2">
      <dt className={strong ? "font-medium" : "text-muted-foreground"}>{label}</dt>
      <dd className={strong ? "font-semibold" : "font-medium"}><Money value={value} currency={false} /></dd>
    </div>
  );
}

function Notes({ data, current }: { data: ProjectionResponse; current: MonthValue }) {
  const { dayToDay } = data.estimate;
  const lookalikes = lookalikeRows(data.estimate, current);
  return (
    <details className="group/notes mt-8 border-t text-[13px] leading-[18px] text-muted-foreground">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-sm font-medium hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        Como a conta é feita
        <ChevronRight className="h-4 w-4 transition-transform group-open/notes:rotate-90" aria-hidden="true" />
      </summary>
      <div className="max-w-prose space-y-3 pb-2 text-pretty">
        <p>
          Cada mês estimado soma as contas fixas e assinaturas cadastradas, as parcelas já conhecidas e o gasto do dia a dia.
        </p>
        <p>{FIXED_RULE}</p>
        <p>{dayToDayNote(data.estimate, current)}</p>
        {dayToDay.months.length > 0 && (
          <ul>
            {dayToDay.months.map((month) => (
              <li key={`${month.year}-${month.month}`} className="flex min-h-9 items-center justify-between gap-4 border-t">
                <span className="first-letter:uppercase">{monthText(month, current)}</span>
                <Money value={month.amount} currency={false} />
              </li>
            ))}
          </ul>
        )}
        <p>
          O dia a dia não inclui fixas, parcelas de compras anteriores nem juros. A primeira parcela de uma compra nova entra,
          porque é gasto novo daquele mês.
        </p>
        {lookalikes.length > 0 && (
          <div>
            <p>Fora do dia a dia, por parecerem pagamento de uma conta fixa já cadastrada:</p>
            <ul className="mt-2">
              {lookalikes.map(({ key, name, months, value }) => (
                <li key={key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-t py-1.5">
                  <span className="min-w-0 truncate text-foreground" title={name}>{name}</span>
                  <span className="text-right tabular-nums">{value}</span>
                  <span className="col-span-2">{months}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p>{incomeNote(data.estimate)}</p>
      </div>
    </details>
  );
}

function LoadingState() {
  const block = "animate-pulse rounded-md bg-muted";
  return (
    <div role="status" className="pt-3">
      <span className="sr-only">Carregando projeção...</span>
      <div className="grid gap-x-14 gap-y-6 lg:grid-cols-[336px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className={`${block} h-5 w-48`} />
          <div className={`${block} h-12 w-56`} />
          <div className={`${block} h-16`} />
        </div>
        <div className="space-y-3">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className={`${block} h-11`} />
          ))}
        </div>
      </div>
    </div>
  );
}
