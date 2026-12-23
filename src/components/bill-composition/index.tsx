import Link from "next/link";
import { ComparisonBar, Money, monthName } from "@/components/common";
import { itemType, type composeBill } from "@/lib/bill-composition";
import type { CardStatement, CardStatementsResponse } from "@/lib/card-statements/types";
import { ChevronRight } from "lucide-react";
import { labels } from "./labels";
export { BillItems } from "./BillItems";

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const title = "text-[15px] font-semibold leading-5";
const note = "text-[13px] leading-[18px] text-muted-foreground";

type Summary = ReturnType<typeof composeBill>;

export function BillComposition({
  bill,
  previous,
  summary,
}: {
  bill: CardStatement;
  previous?: CardStatementsResponse["previous"];
  summary: Summary;
}) {
  const { parts, extras } = summary;
  const month = Number(bill.dueDate.slice(5, 7));
  const open = bill.status === "open";
  const max = Math.max(0, ...parts.flatMap((p) => [p.cents, p.previousCents ?? 0]));

  return (
    <section aria-label="Raio-X da fatura" className="tabular-nums">
      <h2 className="section-title">Composição da fatura</h2>
      {previous && (
        <p className={`${note} mt-2`}>
          <span className="mr-2 inline-block h-3 w-0.5 bg-foreground/55 align-middle" />
          {monthName({ month: month === 1 ? 12 : month - 1 })}
          {previous.partial ? " (parcial)" : ""}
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
              {!!differenceCents && (
                <div className="text-xs font-normal text-muted-foreground">
                  <Money value={differenceCents / 100} sign="always" />
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      {extras.map(({ key, cents, items }) => (
        <div key={key} className="flex min-h-[42px] items-center justify-between gap-3 border-t py-2 text-sm">
          <span>{labels[itemType(items[0])]}</span>
          <Money value={cents / 100} />
        </div>
      ))}
      <div className="flex items-center justify-between gap-3 border-t py-3 font-semibold">
        {open ? "Total estimado" : "Total do banco"} <Money value={bill.totalCents / 100} />
      </div>
      <details className="group border-t text-[13px] leading-[18px] text-muted-foreground">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium hover:text-foreground [&::-webkit-details-marker]:hidden">
          Como o valor é calculado <ChevronRight aria-hidden className="size-4 group-open:rotate-90" />
        </summary>
        <div className="space-y-2 pb-3">
          <p>
            Os percentuais consideram apenas compras novas, parcelas herdadas, recorrentes e encargos.
            Créditos e pagamentos entram com sinal negativo.
          </p>
          <p>
            {open
              ? "O acumulado pode mudar até o fechamento e não confirma uma saída no caixa."
              : bill.differenceCents
                ? "A diferença sem detalhe completa o total do banco sem alterar os gastos por tipo."
                : "Os itens conferem com o total do banco."}
          </p>
          {bill.items.some((item) => item.kind === "payment") && (
            <p>Os créditos de pagamento já entram no total do banco e podem liquidar a fatura anterior.</p>
          )}
          {!open && !bill.paidDate && (
            <p>
              Sem débito confirmado para esta fatura. O total do banco pode ser diferente do saldo a pagar.
            </p>
          )}
          {open && bill.closingDate && <p>As datas previstas seguem a regra atual do cartão.</p>}
          {open && bill.items.some((item) => item.outsideCycle) && (
            <p>
              O corte pode ter mudado. Incluímos pendências anteriores ao início previsto, após a última
              compra da fatura fechada.
            </p>
          )}
          {open && !bill.closingDate && (
            <p>
              O cadastro diverge das três últimas faturas. O vencimento segue o histórico e o total inclui
              apenas pendências do banco.
            </p>
          )}
        </div>
      </details>
    </section>
  );
}

export function EndingPurchases({ bill, summary }: { bill: CardStatement; summary: Summary }) {
  const { ending, releasedCents, continuingCents } = summary.installments;
  if (!bill.items.some((item) => item.installment)) return null;
  return (
    <div className="border-b pb-1">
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
        Parcelas que continuam somam <Money value={continuingCents / 100} /> na próxima fatura (estimativa
        mínima).
      </p>
      <Link
        className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
        href={`/compromissos?ver=parcelas&mes=${bill.dueDate.slice(0, 7)}`}
      >
        Ver evolução das parcelas →
      </Link>
    </div>
  );
}
