"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { CardHealthSection } from "@/components/CardHealthSection";
import type { MonthValue } from "@/components/common";
import type { CardLine } from "@/lib/card-statements/types";
import { CardRates } from "./CardRates";

/** Saúde e taxas dos cartões, recolhidas. Só consulta a saúde quando aberta. */
export function MoreAboutCards({ lines, period }: { lines: CardLine[]; period: MonthValue }) {
  const [open, setOpen] = useState(false);
  if (!lines.length) return null;
  return (
    <details className="group border-t" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium hover:text-primary [&::-webkit-details-marker]:hidden">
        Mais sobre os cartões <ChevronRight aria-hidden className="size-4 text-muted-foreground group-open:rotate-90" />
      </summary>
      {open && (
        <div className="space-y-6 pb-6 pt-2">
          <CardHealthSection month={period.month} year={period.year} />
          <section className="min-w-0 border-t pt-6">
            <h2 className="section-title mb-3">Taxas dos cartões</h2>
            <CardRates lines={lines} />
          </section>
        </div>
      )}
    </details>
  );
}
