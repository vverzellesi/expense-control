"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { EmptyState, PeriodPicker, type MonthValue } from "@/components/common";
import { CardsOverview } from "@/components/card-statements/CardsOverview";
import { MoreAboutCards } from "@/components/card-statements/MoreAboutCards";
import { StatementView } from "@/components/card-statements/StatementView";
import { StatementDocumentSummary } from "@/components/StatementDocumentSummary";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CardLine, CardStatementsResponse } from "@/lib/card-statements/types";
import { getBusinessToday } from "@/lib/date-utils";

function query(period: MonthValue | null, origin?: string | null) {
  const params = new URLSearchParams(period ? { month: String(period.month), year: String(period.year) } : {});
  if (origin) params.set("origin", origin);
  return params.toString();
}

function Bills() {
  const params = useSearchParams();
  const router = useRouter();
  const month = Number(params.get("month"));
  const year = Number(params.get("year"));
  // Sem mês no endereço, a API escolhe a fatura aberta do cartão.
  const chosen = Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(year) && year >= 1900 && year <= 9999
    ? { month, year } : null;
  const origin = params.get("origin");
  const key = query(chosen, origin);
  const [result, setResult] = useState<{ key: string; data?: CardStatementsResponse; missing?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const [lines, setLines] = useState<CardLine[]>();
  const current = result?.key === key ? result : undefined;
  const data = current?.data;
  const period = chosen ?? data?.period ?? getBusinessToday();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/bills/statements?${key}`, { signal: controller.signal, cache: "no-store" });
        const data = response.ok ? await response.json() as CardStatementsResponse : undefined;
        if (!controller.signal.aborted) setResult({ key, data, missing: response.status === 404 });
      } catch {
        if (!controller.signal.aborted) setResult({ key });
      }
    }
    load();
    return () => controller.abort();
  }, [key, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bills/cards", { signal: controller.signal, cache: "no-store" })
      .then(response => (response.ok ? response.json() : null))
      .then((body: { cards?: CardLine[] } | null) => {
        if (!controller.signal.aborted) setLines(body?.cards ?? []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLines([]);
      });
    return () => controller.abort();
  }, [attempt]);

  function navigate(value: MonthValue | null, name?: string | null) {
    router.push(`/bills?${query(value, name)}`, { scroll: false });
  }

  const overview = !!lines && lines.length > 1;
  const pdf = data && !data.shared && (!data.statement || data.statement.source === "estimate");

  return (
    <div>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <h1 className="page-title">Faturas</h1>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-1">
          {data?.origin && lines && !overview && data.cards.length > 1 && (
            <Select value={data.origin} onValueChange={name => navigate(null, name)}>
              <SelectTrigger aria-label="Cartão" className="h-11 w-full max-w-full sm:w-48 md:h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.cards.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <PeriodPicker value={period} min={{ year: 1900, month: 1 }} max={{ year: 9999, month: 12 }}
            onChange={next => navigate(next, data?.origin ?? origin)} />
        </div>
      </header>

      {lines && (
        <CardsOverview lines={lines} selected={data?.origin ?? origin}
          hrefFor={name => `/bills?${query(null, name)}`} />
      )}

      <div aria-live="polite">
        {!current ? (
          <p className="border-t py-6 text-muted-foreground">Consultando fatura…</p>
        ) : !data ? (
          <EmptyState title={current.missing ? "Cartão indisponível" : "Não foi possível consultar a fatura"}
            action={current.missing ? (
              <Button variant="outline" onClick={() => navigate(chosen)}>Ver cartões disponíveis</Button>
            ) : (
              <Button variant="outline" onClick={() => { setResult(undefined); setAttempt(value => value + 1); }}>
                Tentar novamente
              </Button>
            )} />
        ) : (
          <StatementView key={key} data={data} period={period} />
        )}
      </div>

      {data && (
        <div className="mt-8">
          {lines && <MoreAboutCards lines={lines} period={period} />}
          {pdf && <StatementDocumentSummary period={period} />}
        </div>
      )}
    </div>
  );
}

export default function BillsPage() {
  return <Suspense fallback={<h1 className="page-title">Faturas</h1>}><Bills /></Suspense>;
}
