import { useEffect, useRef, useState } from "react";
import { CircleAlert, Info } from "lucide-react";
import { monthName, type MonthValue } from "@/components/common";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MONTH_LABELS } from "@/lib/constants";
import type { BillEvidence } from "@/lib/spending";
import { cn } from "@/lib/utils";

export type BillFlags = Pick<BillEvidence, "hasAdjustment" | "hasUndetailedBills">;
export const hasBillMark = (flags: BillFlags) => flags.hasAdjustment || flags.hasUndetailedBills;

export function BillMarker({
  month,
  year,
  hasAdjustment,
  hasUndetailedBills,
  showMonth = false,
}: MonthValue & BillFlags & { showMonth?: boolean }) {
  const [open, setOpen] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);
  const timer = useRef<number>();
  const cancelClose = () => window.clearTimeout(timer.current);
  useEffect(() => cancelClose, []);
  function closeAfterHover() {
    cancelClose();
    timer.current = window.setTimeout(() => setOpen(false), 200);
  }
  if (!hasAdjustment && !hasUndetailedBills) return null;

  const Icon = hasUndetailedBills ? CircleAlert : Info;
  const message = [
    hasAdjustment && "O ajuste evitou contar a compra duas vezes.",
    hasUndetailedBills && "Parte da fatura sem detalhe foi estimada.",
  ]
    .filter(Boolean)
    .join(" ");
  const period = `${monthName({ month })} de ${year}`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`Fatura de ${period}. ${message}`}
        className={cn(
          "flex items-center justify-center gap-1 rounded-sm text-xs focus-visible:ring-2 focus-visible:ring-ring",
          showMonth ? "h-11 shrink-0 gap-0.5 md:h-7 md:gap-1 md:px-1" : "absolute bottom-0 h-11 w-full md:h-7",
          hasUndetailedBills ? "text-warning" : "text-muted-foreground",
        )}
        onMouseEnter={() => {
          cancelClose();
          setOpen(true);
        }}
        onMouseLeave={(event) => {
          if (!event.currentTarget.matches(":focus")) closeAfterHover();
        }}
        onKeyDown={(event) => {
          if (event.key === "Tab" && !event.shiftKey && open && link.current) {
            event.preventDefault();
            link.current.focus();
          }
        }}
        onFocus={() => setOpen(true)}
        onClick={(event) => {
          // O foco já pode ter aberto a dica antes do clique.
          event.preventDefault();
          setOpen(true);
        }}
      >
        <Icon className="size-3.5" aria-hidden="true" />
        {showMonth && (
          <span>
            {MONTH_LABELS[month - 1]}/<span className="hidden md:inline">{String(year).slice(0, 2)}</span>
            {String(year).slice(-2)}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        aria-label={`Fatura de ${period}`}
        onMouseEnter={cancelClose}
        onMouseLeave={closeAfterHover}
        side="top"
        collisionPadding={12}
        className="w-64 p-3 text-sm"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <p>{message}</p>
        <a
          ref={link}
          className="mt-2 block font-medium underline underline-offset-4"
          href={`/dashboard?month=${month}&year=${year}#ajustes-fatura`}
        >
          Visão do mês · {period}
        </a>
      </PopoverContent>
    </Popover>
  );
}

export function ReportBillMarkers({ months }: { months: (MonthValue & BillFlags)[] }) {
  const marked = months.filter(hasBillMark);
  if (!marked.length) return null;
  return (
    <div role="group" aria-label="Ajustes de fatura" className="flex max-w-full shrink-0 gap-1 overflow-x-auto md:gap-2">
      {marked.map((m) => (
        <BillMarker key={`${m.year}-${m.month}`} {...m} showMonth />
      ))}
    </div>
  );
}
