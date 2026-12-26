import { cn } from "@/lib/utils";
import { LEVEL_CLASS, scaleLabels } from "./levels";

/** O que cada cor quer dizer, em reais. */
export function ScaleLegend({ scale }: { scale: number[] }) {
  const labels = scaleLabels(scale);
  if (labels.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
      <span>Gasto no dia (R$)</span>
      <ul className="flex flex-wrap gap-x-3 gap-y-1.5">
        {labels.map(({ level, label }) => (
          <li key={level} className="flex items-center gap-1.5 whitespace-nowrap">
            <span className={cn("h-3 w-3 rounded-[3px]", LEVEL_CLASS[level])} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}
