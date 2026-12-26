import { SegmentedControl, type MonthValue } from "@/components/common";
import type { Span } from "./view";

const SPANS = [
  { value: "month", label: "Mês" },
  { value: "12m", label: "12 meses" },
  { value: "year", label: "Ano" },
] as const;
const DISPLAYS = [
  { value: "list", label: "Resumo" },
  { value: "calendar", label: "Calendário" },
] as const;
export type Display = (typeof DISPLAYS)[number]["value"];

interface SpendingControlsProps {
  span: Span;
  onSpan: (span: Span) => void;
  display: Display;
  onDisplay: (display: Display) => void;
}

/** Recorte do período e forma de ver, iguais no resumo e no calendário. */
export function SpendingControls({ span, onSpan, display, onDisplay }: SpendingControlsProps) {
  return (
    <div className="mt-2 flex flex-col gap-2 md:mt-6 md:flex-row md:justify-between">
      <SegmentedControl label="Período" options={SPANS} value={span} onChange={onSpan} />
      <SegmentedControl label="Forma de ver" options={DISPLAYS} value={display} onChange={onDisplay} />
    </div>
  );
}

/** O ano em andamento e os 12 meses terminam, no máximo, no mês atual. */
export function periodForSpan(span: Span, period: MonthValue, today: MonthValue): MonthValue {
  const isFuture = period.year > today.year || (period.year === today.year && period.month > today.month);
  return span !== "month" && isFuture ? today : period;
}
