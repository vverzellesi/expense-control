import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Money } from "@/components/common";
import type { CardLine } from "@/lib/card-statements/types";
import { cn } from "@/lib/utils";
import { monthOf } from "./dates";

const statuses = { open: "Aberta", closed: "Fechada", partial: "Parcialmente paga", paid: "Paga" };
const short = (date: string) => Number(date.slice(-2)) + " " + monthOf(date).slice(0, 3);
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });
const columns = "lg:grid-cols-[minmax(0,1fr)_150px_120px_120px_120px] lg:gap-x-6";

function limitUse(line: CardLine) {
  const total = line.bill?.totalCents;
  if (!line.creditLimit || line.creditLimit <= 0 || total == null || total <= 0) return null;
  return percent.format(total / 100 / line.creditLimit) + " do limite";
}

function Row({ line, href, selected }: { line: CardLine; href: string; selected: boolean }) {
  const bill = line.bill;
  const status = bill?.status ? statuses[bill.status] : null;
  const closing = bill?.closingDate && bill.status === "open" ? short(bill.closingDate) : null;
  const due = bill?.dueDate ? short(bill.dueDate) : null;
  const limit = limitUse(line);
  const mobile = [
    status,
    closing && "fecha " + closing,
    due && "vence " + due,
    limit,
  ].filter(Boolean).join(" · ");
  return (
    <li className="border-t">
      <Link
        href={href}
        prefetch={false}
        scroll={false}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "row-interactive relative grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-2 pl-3 text-[15px] leading-5 lg:min-h-11 lg:py-0 lg:text-sm",
          columns,
          selected && "before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary"
        )}
      >
        <span className={cn("min-w-0 truncate font-medium", selected && "text-primary")}>{line.name}</span>
        <span className="text-right font-medium lg:order-none">
          {bill?.totalCents != null ? <Money value={bill.totalCents / 100} /> :
            <span className="text-[13px] font-normal text-muted-foreground">Sem fatura aberta</span>}
        </span>
        <span className="col-span-2 truncate text-xs text-muted-foreground lg:hidden">
          {mobile || "Sem fechamento e vencimento cadastrados"}
        </span>
        <span className="hidden text-[13px] text-muted-foreground lg:block">{closing ?? status ?? "—"}</span>
        <span className="hidden text-[13px] text-muted-foreground lg:block">{due ?? "—"}</span>
        <span className="hidden text-right text-[13px] text-muted-foreground lg:block">{limit ?? "—"}</span>
      </Link>
    </li>
  );
}

interface Props {
  lines: CardLine[];
  selected: string | null;
  hrefFor: (name: string) => string;
}

/** Uma linha por cartão em uso, na ordem de uso. Também troca o cartão da tela. */
export function CardsOverview({ lines, selected, hrefFor }: Props) {
  const inUse = lines.filter(line => line.inUse);
  const others = lines.filter(line => !line.inUse);
  if (lines.length < 2) return null;
  return (
    <nav aria-label="Cartões" className="mb-6">
      {inUse.length > 0 && (
        <>
          <div className={cn("hidden gap-x-3 pb-2 pl-3 text-xs text-muted-foreground lg:grid", columns)} aria-hidden>
            <span>Cartão</span>
            <span className="text-right">Fatura aberta</span>
            <span>Fechamento</span>
            <span>Vencimento</span>
            <span className="text-right">Uso do limite</span>
          </div>
          <ul>
            {inUse.map(line => (
              <Row key={line.name} line={line} href={hrefFor(line.name)} selected={line.name === selected} />
            ))}
          </ul>
        </>
      )}
      {others.length > 0 && (
        <details className="group border-t" open={others.some(line => line.name === selected) || undefined}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 pl-3 text-[13px] font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            Outros cartões ({others.length})
            <ChevronRight aria-hidden className="size-4 group-open:rotate-90" />
          </summary>
          <p className="pb-2 pl-3 text-xs text-muted-foreground">Sem gastos nos últimos 12 meses.</p>
          <ul>
            {others.map(line => (
              <li key={line.name} className="border-t">
                <Link
                  href={hrefFor(line.name)}
                  prefetch={false}
                  scroll={false}
                  aria-current={line.name === selected ? "true" : undefined}
                  className={cn(
                    "row-interactive flex min-h-11 items-center pl-3 text-[15px] lg:text-sm",
                    line.name === selected && "font-medium text-primary"
                  )}
                >
                  {line.name}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </nav>
  );
}
