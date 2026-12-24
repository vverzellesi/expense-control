"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { getBusinessToday } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

const views = [
  ["/dashboard", "Mês calendário"],
  ["/caixa", "Fluxo de caixa"],
  ["/bills", "Faturas"],
] as const;

export function FinancialViews() {
  const path = usePathname();
  const params = useSearchParams();
  const today = getBusinessToday();
  const month = Number(params.get("month"));
  const year = Number(params.get("year"));
  const valid = Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(year) && year >= 1900 && year <= 9999;
  const future = year * 12 + month > today.year * 12 + today.month;
  return (
    <nav aria-label="Visões financeiras" className="mb-7 flex justify-between gap-2 border-b sm:justify-start sm:gap-7">
      {views.map(([href, label]) => {
        const active = path === href;
        const period = !valid || (future && href !== "/bills") ? today : { month, year };
        // No mês corrente, Faturas abre a fatura aberta, que pode vencer no mês seguinte.
        const current = period.month === today.month && period.year === today.year;
        const target = href === "/bills" && current ? href : href + "?month=" + period.month + "&year=" + period.year;
        return (
          <Link
            key={href}
            href={active ? path + (params.toString() ? "?" + params.toString() : "") : target}
            prefetch={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center border-b-2 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm",
              active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
