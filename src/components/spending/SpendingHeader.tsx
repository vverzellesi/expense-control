import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { PeriodPicker, type MonthValue } from "@/components/common";

interface SpendingHeaderProps {
  title: string;
  /** Do nível mais alto ao que fica logo acima do título. */
  trail?: { label: string; href: string }[];
  period: MonthValue;
  onPeriodChange: (period: MonthValue) => void;
  max?: MonthValue;
}

/** Trilha e mês. No celular, a trilha vira um botão de voltar e o topo fica preso. */
export function SpendingHeader({ title, trail = [], period, onPeriodChange, max }: SpendingHeaderProps) {
  const parent = trail[trail.length - 1];

  return (
    <header className="sticky top-0 z-20 -mx-5 -mt-4 flex h-14 items-center justify-between gap-4 bg-background px-5 md:static md:mx-0 md:mt-0 md:h-8 md:px-0">
      <div className="flex min-w-0 items-center gap-2">
        {parent && (
          <Link
            href={parent.href}
            aria-label={`Voltar para ${parent.label}`}
            className="-ml-3 -mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:hidden"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
        )}
        {parent && (
          <nav aria-label="Trilha" className="hidden min-w-0 shrink-0 md:block">
            <ol className="flex items-center gap-2 text-lg leading-6 tracking-[-0.015em] text-muted-foreground">
              {trail.map(({ label, href }) => (
                <li key={href} className="flex items-center gap-2">
                  <Link
                    href={href}
                    title={label}
                    className="max-w-56 truncate rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {label}
                  </Link>
                  <span aria-hidden="true">/</span>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <h1 className="page-title truncate" title={title}>
          {title}
        </h1>
      </div>
      <PeriodPicker
        value={period}
        onChange={onPeriodChange}
        max={max}
        className="-mr-1.5 ml-0 shrink-0 [&_.page-title]:text-sm [&_.page-title]:font-medium [&_.page-title]:tracking-normal max-md:[&>button]:hidden md:-mr-2 md:ml-0"
      />
    </header>
  );
}
