import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { DailyOption, DailyResult } from "@/lib/spending-views/daily";
import { cn } from "@/lib/utils";
import { hasFilters, type CalendarView } from "./view";

/** Valor do item que tira o filtro. O Select não aceita texto vazio. */
const ALL = "__all__";
/** Uma lista maior que isso não se percorre. O estabelecimento escolhido sempre aparece. */
const MAX_OPTIONS = 60;

interface FilterProps {
  label: string;
  allLabel: string;
  options: DailyOption[];
  value: string | null;
  /** Nome do valor escolhido quando ele não está nas opções. */
  fallback: string;
  onChange: (value: string | null) => void;
  className?: string;
}

function Filter({ label, allLabel, options, value, fallback, onChange, className }: FilterProps) {
  const visible = options.slice(0, MAX_OPTIONS);
  const selected = value === null || visible.some(({ key }) => key === value)
    ? null
    : (options.find(({ key }) => key === value) ?? { key: value, label: fallback, total: 0 });
  return (
    <Select value={value ?? ALL} onValueChange={(next) => onChange(next === ALL ? null : next)}>
      <SelectTrigger
        aria-label={label}
        className={cn("h-11 min-w-0 border-border text-[13px] font-medium md:h-9 md:w-48 [&>span]:truncate", value && "border-primary", className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-80 max-w-[calc(100vw-24px)]">
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {[...(selected ? [selected] : []), ...visible].map(({ key, label: name }) => (
          <SelectItem key={key} value={key}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface CalendarFiltersProps {
  view: CalendarView;
  data: DailyResult;
  categoryName: string;
  onChange: (filters: Partial<CalendarView>) => void;
}

export function CalendarFilters({ view, data, categoryName, onChange }: CalendarFiltersProps) {
  const id = useId();
  const { categories, origins, merchants } = data.options;
  return (
    <section aria-label="Filtros" className="mt-3 flex flex-col gap-x-4 gap-y-2 md:mt-4 md:flex-row md:flex-wrap md:items-center">
      <div className="grid grid-cols-2 gap-2 md:flex">
        <Filter
          label="Categoria"
          allLabel="Todas as categorias"
          options={categories}
          value={view.categoryId}
          fallback={categoryName}
          onChange={(categoryId) => onChange({ categoryId })}
        />
        <Filter
          label="Conta"
          allLabel="Todas as contas"
          options={origins}
          value={view.origin}
          fallback={view.origin ?? ""}
          onChange={(origin) => onChange({ origin })}
        />
        <Filter
          label="Estabelecimento"
          allLabel="Todos os estabelecimentos"
          options={merchants}
          value={view.merchant}
          fallback={data.merchantName ?? view.merchant ?? ""}
          onChange={(merchant) => onChange({ merchant })}
          className="max-md:col-span-2 md:w-60"
        />
      </div>
      <div className="flex min-h-11 items-center gap-3 md:min-h-9">
        <Switch
          id={id}
          checked={view.everyday}
          onCheckedChange={(everyday) => onChange({ everyday })}
          aria-describedby={id + "-nota"}
        />
        <label htmlFor={id} className="cursor-pointer py-1 text-[13px] leading-[18px]">
          <span className="font-medium">Só o dia a dia</span>
          <span id={id + "-nota"} className="block text-xs text-muted-foreground">
            Sem fixos, parcelas antigas e juros
          </span>
        </label>
        {hasFilters(view) && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto min-h-11 text-muted-foreground md:min-h-9"
            onClick={() => onChange({ categoryId: null, merchant: null, origin: null, everyday: false })}
          >
            Limpar filtros
          </Button>
        )}
      </div>
    </section>
  );
}
