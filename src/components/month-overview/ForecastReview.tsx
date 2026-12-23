import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Money } from "@/components/common";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import { dueThisMonth, lastDayOf, monthQuery, STATUS_LABELS } from "./view";

const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

export function ForecastReview({ commitments }: { commitments: CommitmentsResponse }) {
  const { forecast } = commitments;
  if (!forecast) return null;
  const { asOf, minimum, maximum, reviews, cashBills } = forecast;
  const [year, month, day] = asOf.split("-").map(Number);
  const today = { year, month, day };
  const { items } = dueThisMonth(commitments, today);
  const recurring = [...commitments.fixed, ...commitments.subscriptions];
  const query = monthQuery(today);
  const end = `${lastDayOf(today)}/${asOf.slice(5, 7)}`;
  if (!items.length && !reviews.length && !cashBills.length) {
    return <p className="py-3 text-sm text-muted-foreground">Nenhum compromisso previsto até {end}.</p>;
  }
  return (
    <details className="group/forecast mt-4 min-w-0 rounded-xl bg-muted/60 px-4 text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-sm py-3 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-1">
          Conferir previsão
          <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open/forecast:rotate-180" />
        </span>
        {reviews.length > 0 && (
          <span className="text-xs text-warning">
            {reviews.length === 1 ? "1 possível duplicidade" : `${reviews.length} possíveis duplicidades`}
          </span>
        )}
        <span className="flex flex-wrap items-baseline gap-x-1.5">
          <Money value={minimum} />
          {reviews.length > 0 && <>a <Money value={maximum} /></>}
        </span>
      </summary>
      <div className="space-y-3 border-t pb-4 pt-3">
        <h3 className="font-medium">Previsão de consumo até {end}</h3>
        <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
          Posição em {dayMonth(asOf)}. A previsão usa os cadastros e lançamentos do mês e fica separada do gasto registrado.
          {(items.some(({ status }) => status === "confirmed") || cashBills.some(({ confirmed }) => confirmed)) &&
            " Confirmado indica um lançamento futuro já registrado, sem comprovar o pagamento."}
        </p>
        <ul className="divide-y">
          {reviews.map(({ recurringId, amount, method, recordedDate, recordedAmount, reason }) => {
            const item = recurring.find(({ id }) => id === recurringId);
            return (
              <li key={recurringId} className="space-y-1 py-2">
                <div className="flex flex-wrap justify-between gap-x-3 font-medium">
                  <span className="min-w-0 break-words">{item?.description ?? "Recorrência"}</span>
                  <Money value={amount} sign="always" />
                </div>
                <p className="font-medium text-warning">Pode já ter sido pago</p>
                <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
                  {method === "boleto" ? "Boleto" : "Lançamento fixo"} de {dayMonth(recordedDate)} no valor de <Money value={recordedAmount} /> já incluído no gasto.
                  {" "}{reason} Nenhum vínculo é criado. A previsão maior considera a recorrência como outra cobrança.
                </p>
              </li>
            );
          })}
          {items.map(({ id, title, date, kind, status, amount }) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
              <div className="min-w-0 break-words">
                {title}
                <p className="text-xs text-muted-foreground">
                  {dayMonth(date)} · {kind} · {status && STATUS_LABELS[status]}
                </p>
              </div>
              <Money value={amount} />
            </li>
          ))}
        </ul>
        {reviews.length > 0 && (
          <dl className="space-y-1 border-t pt-2">
            <div className="flex flex-wrap justify-between gap-x-3">
              <dt>{reviews.length === 1 ? "Sem o item em revisão" : "Sem os itens em revisão"}</dt><dd><Money value={minimum} /></dd>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3">
              <dt>{reviews.length === 1 ? "Com o item em revisão" : "Com os itens em revisão"}</dt><dd><Money value={maximum} /></dd>
            </div>
          </dl>
        )}
        {cashBills.length > 0 && (
          <section className="border-t pt-3">
            <h3 className="font-medium">Faturas no caixa</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Pagamentos previstos à parte. As compras já contam no consumo.
            </p>
            {cashBills.map(({ card, date, amount, confirmed }, index) => (
              <Link key={`${card}-${index}`} href={`/bills?${query}&origin=${encodeURIComponent(card)}`}
                className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 text-primary hover:underline">
                <span className="min-w-0 break-words">{card} · {dayMonth(date)} · {confirmed ? "Confirmado" : date < asOf ? "Sem lançamento" : "Estimativa"}</span>
                <Money value={amount} />
              </Link>
            ))}
            <Link className="inline-flex min-h-11 items-center font-medium text-primary hover:underline" href={`/caixa?${query}`}>
              Ver fluxo de caixa
            </Link>
          </section>
        )}
      </div>
    </details>
  );
}
