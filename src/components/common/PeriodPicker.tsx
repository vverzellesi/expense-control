"use client";

import { useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { MONTH_LABELS } from "@/lib/constants";
import { compareMonths, monthName, shiftMonth, type MonthValue } from "./month";

const navButton =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35 md:h-8 md:w-8";

export interface PeriodPickerProps {
  value: MonthValue;
  onChange: (value: MonthValue) => void;
  /** Primeiro mês permitido. */
  min?: MonthValue;
  /** Último mês permitido. Passe o mês atual para bloquear o futuro. */
  max?: MonthValue;
  /** Transforma o mês no título (h1) da página. */
  asTitle?: boolean;
  className?: string;
}

/** Mês com setas e uma grade para saltar direto. Controlado por quem usa. */
export function PeriodPicker({ value, onChange, min, max, asTitle, className }: PeriodPickerProps) {
  const [open, setOpen] = useState(false);
  const [visibleYear, setVisibleYear] = useState(value.year);

  const allowed = (month: MonthValue) =>
    (!min || compareMonths(month, min) >= 0) && (!max || compareMonths(month, max) <= 0);
  const previous = shiftMonth(value, -1);
  const next = shiftMonth(value, 1);
  const Title = asTitle ? "h1" : "div";

  return (
    <div className={cn("-ml-3 flex items-center md:-ml-2 md:gap-1", className)}>
      <button
        type="button"
        aria-label="Mês anterior"
        disabled={!allowed(previous)}
        onClick={() => onChange(previous)}
        className={navButton}
      >
        <ChevronLeft className="h-[18px] w-[18px]" />
      </button>
      <Popover
        open={open}
        onOpenChange={(isOpen) => {
          if (isOpen) setVisibleYear(value.year);
          setOpen(isOpen);
        }}
      >
        <Title className="page-title">
          <PopoverTrigger className="flex h-11 items-center gap-1.5 rounded-md px-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:h-8">
            <span className="first-letter:uppercase">{monthName(value)}</span>{" "}
            <span
              className={cn(
                "font-normal text-muted-foreground",
                value.year === new Date().getFullYear() && "max-md:sr-only"
              )}
            >
              {value.year}
            </span>
            <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </PopoverTrigger>
        </Title>
        <PopoverContent align="start" className="w-64 p-3">
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="Ano anterior"
              disabled={!allowed({ month: 12, year: visibleYear - 1 })}
              onClick={() => setVisibleYear(visibleYear - 1)}
              className={navButton}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-medium" aria-live="polite">{visibleYear}</span>
            <button
              type="button"
              aria-label="Próximo ano"
              disabled={!allowed({ month: 1, year: visibleYear + 1 })}
              onClick={() => setVisibleYear(visibleYear + 1)}
              className={navButton}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {MONTH_LABELS.map((label, index) => {
              const month = { month: index + 1, year: visibleYear };
              const selected = compareMonths(month, value) === 0;
              return (
                <button
                  key={label}
                  type="button"
                  aria-label={`${monthName(month)} de ${visibleYear}`}
                  aria-pressed={selected}
                  disabled={!allowed(month)}
                  onClick={() => {
                    onChange(month);
                    setOpen(false);
                  }}
                  className={cn(
                    "h-11 rounded-md text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35 md:h-9",
                    selected
                      ? "bg-foreground/[0.06] text-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
      <button
        type="button"
        aria-label="Próximo mês"
        disabled={!allowed(next)}
        onClick={() => onChange(next)}
        className={navButton}
      >
        <ChevronRight className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}

export interface ComparePickerProps {
  /** Como "novembro" ou "média de 6 meses". */
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/** "Comparar com novembro". O traço é a cor da linha do período comparado. */
export function ComparePicker({ options, value, onChange, className }: ComparePickerProps) {
  const selected = options.find((option) => option.value === value);

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className={cn(
          "flex h-11 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-[13px] font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8",
          className
        )}
      >
        <span className="mr-0.5 h-0.5 w-3 bg-chart-compare" aria-hidden="true" />
        <span className="sr-only font-normal text-muted-foreground md:not-sr-only">Comparar com</span>
        {selected?.label}
        <ChevronDown className="h-[15px] w-[15px] text-muted-foreground" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-48 rounded-lg border bg-popover p-1 text-popover-foreground shadow-float"
        >
          <DropdownMenu.RadioGroup value={value} onValueChange={onChange}>
            {options.map((option) => (
              <DropdownMenu.RadioItem
                key={option.value}
                value={option.value}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-md px-2.5 text-sm outline-none data-[highlighted]:bg-muted md:min-h-9"
              >
                {option.label}
                <DropdownMenu.ItemIndicator>
                  <Check className="h-4 w-4 text-muted-foreground" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
