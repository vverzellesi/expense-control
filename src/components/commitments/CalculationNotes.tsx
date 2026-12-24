import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Money } from "@/components/common";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import { dayMonth, EXPECTED_LABEL, monthInText, parseMonth } from "./month-view";

/** Regras do cálculo, recolhidas. Explica o que ficou de fora e o que conta só uma vez. */
export function CalculationNotes({ data }: { data: CommitmentsResponse }) {
  const { excluded, unlinkedCharges, income, forecast } = data;
  const inText = (key: string) => monthInText(key, data.currentMonth);
  const { month, year } = parseMonth(data.currentMonth);
  const query = `month=${month}&year=${year}`;
  const cashBills = forecast?.cashBills ?? [];

  return (
    <details className="group/notes mt-8 border-t text-[13px] leading-[18px] text-muted-foreground">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-sm font-medium hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        Como o valor é calculado
        <ChevronRight className="h-4 w-4 transition-transform group-open/notes:rotate-90" aria-hidden="true" />
      </summary>
      <div className="max-w-prose space-y-3 pb-2 text-pretty">
        <p>
          O total soma contas fixas, assinaturas e parcelas do mês. Registrado significa que existe um
          lançamento com data até hoje. A data não comprova o pagamento. Para as previsões, usamos a última
          cobrança vinculada ou o valor do cadastro. O que parece já pago fica em Para conferir, fora do valor que ainda
          vence.
        </p>
        {income.monthlyAverage !== null && income.periodStart && income.periodEnd && (
          <p>
            A renda média considera o que entrou{" "}
            {income.monthsConsidered === 1
              ? `em ${inText(income.periodEnd)}`
              : `de ${inText(income.periodStart)} a ${inText(income.periodEnd)}`}
            .
          </p>
        )}
        {unlinkedCharges.length > 0 && (
          <p>
            {unlinkedCharges.length === 1
              ? "Um lançamento está marcado como fixo ou parcelado, mas sem cadastro. O app não sabe se ele vai se repetir, então ele conta só no próprio mês."
              : `${unlinkedCharges.length} lançamentos estão marcados como fixos ou parcelados, mas sem cadastro. O app não sabe se vão se repetir, então cada um conta só no próprio mês.`}
          </p>
        )}
        {excluded.length > 0 && (
          <div>
            <p>
              Faturas de cartão ficam fora do total, porque as compras delas já contam uma a uma. Somar a fatura contaria o
              mesmo gasto duas vezes. Estas ficaram de fora neste cálculo.
            </p>
            <ul className="mt-2">
              {excluded.map(({ id, type, description, monthlyAmount }) => (
                <li key={`${type}-${id}`} className="flex min-h-9 items-center justify-between gap-4 border-t">
                  <span className="min-w-0 truncate" title={description}>{description}</span>
                  <Money value={monthlyAmount} currency={false} />
                </li>
              ))}
            </ul>
          </div>
        )}
        {cashBills.length > 0 && forecast && (
          <div>
            <p>Faturas de cartão a pagar neste mês. Ficam fora do total, porque as compras delas já contam.</p>
            <ul className="mt-2">
              {cashBills.map(({ card, date, amount, confirmed }, index) => (
                <li key={`${card}-${index}`} className="border-t">
                  <Link
                    href={`/bills?${query}&origin=${encodeURIComponent(card)}`}
                    className="flex min-h-11 items-center justify-between gap-4 rounded-sm hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring md:min-h-9"
                  >
                    <span className="min-w-0 truncate">
                      {card} · {dayMonth(date)} · {confirmed ? "Confirmado" : date < forecast.asOf ? EXPECTED_LABEL : "Estimativa"}
                    </span>
                    <Money value={amount} currency={false} />
                  </Link>
                </li>
              ))}
            </ul>
            <Link
              className="inline-flex min-h-11 items-center font-medium text-primary hover:underline md:min-h-9"
              href={`/caixa?${query}`}
            >
              Ver fluxo de caixa
            </Link>
          </div>
        )}
      </div>
    </details>
  );
}
