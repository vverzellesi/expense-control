"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { DetailPanel, SegmentedControl } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { activeRange, lastMonths, monthOf, monthRange, periodFromRange, TYPE_LABELS, type TransactionFilters } from "./filters";

type MoreFiltersPatch = Pick<
  TransactionFilters,
  "month" | "range" | "type" | "minAmount" | "maxAmount" | "isFixed" | "isInstallment" | "tag"
>;

interface MoreFiltersProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: TransactionFilters;
  onApply: (patch: MoreFiltersPatch) => void;
  /** Tags presentes na lista carregada. */
  tags: string[];
  today: Date;
}

const ALL = "all";
const TYPES = [
  { value: ALL, label: "Todos" },
  { value: "EXPENSE", label: TYPE_LABELS.EXPENSE },
  { value: "INCOME", label: TYPE_LABELS.INCOME },
  { value: "TRANSFER", label: TYPE_LABELS.TRANSFER },
] as const;

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="border-t py-4">
      <legend className="float-left mb-3 w-full text-[13px] font-medium">{title}</legend>
      <div className="clear-left">{children}</div>
    </fieldset>
  );
}

export function MoreFilters({ open, onOpenChange, ...props }: MoreFiltersProps) {
  const formId = useId();
  return (
    <DetailPanel
      open={open}
      onOpenChange={onOpenChange}
      title="Mais filtros"
      footer={
        <div className="flex gap-2">
          <Button type="reset" form={formId} variant="outline" className="h-11 flex-1 md:h-9">
            Limpar
          </Button>
          <Button type="submit" form={formId} className="h-11 flex-1 md:h-9">
            Aplicar
          </Button>
        </div>
      }
    >
      <FiltersForm {...props} id={formId} onDone={() => onOpenChange(false)} />
    </DetailPanel>
  );
}

function FiltersForm({
  id,
  filters,
  onApply,
  onDone,
  tags,
  today,
}: Omit<MoreFiltersProps, "open" | "onOpenChange"> & { id: string; onDone: () => void }) {
  const [dates, setDates] = useState(() => activeRange(filters));
  const [type, setType] = useState<(typeof TYPES)[number]["value"]>(filters.type || ALL);
  const [minAmount, setMinAmount] = useState(filters.minAmount);
  const [maxAmount, setMaxAmount] = useState(filters.maxAmount);
  const [isFixed, setIsFixed] = useState(filters.isFixed);
  const [isInstallment, setIsInstallment] = useState(filters.isInstallment);
  const [tag, setTag] = useState(filters.tag);
  const tagOptions = Array.from(new Set([...tags, ...(filters.tag ? [filters.tag] : [])])).sort();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const swap = !!minAmount && !!maxAmount && Number(minAmount) > Number(maxAmount);
    onApply({
      ...periodFromRange(dates),
      type: type === ALL ? "" : type,
      minAmount: swap ? maxAmount : minAmount,
      maxAmount: swap ? minAmount : maxAmount,
      isFixed,
      isInstallment,
      tag,
    });
    onDone();
  }

  function handleReset(event: FormEvent) {
    event.preventDefault();
    setDates(monthRange(filters.range ? monthOf(today) : filters.month));
    setType(ALL);
    setMinAmount("");
    setMaxAmount("");
    setIsFixed(false);
    setIsInstallment(false);
    setTag("");
  }

  return (
    <form id={id} onSubmit={handleSubmit} onReset={handleReset}>
      <Group title="Tipo">
        <SegmentedControl label="Tipo" options={TYPES} value={type} onChange={setType} className="md:w-full" />
      </Group>

      <Group title="Valor (R$)">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor={id + "min"} className="text-xs text-muted-foreground">Mínimo</Label>
            <Input
              id={id + "min"} type="number" inputMode="decimal" min="0" step="0.01"
              value={minAmount} onChange={(event) => setMinAmount(event.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={id + "max"} className="text-xs text-muted-foreground">Máximo</Label>
            <Input
              id={id + "max"} type="number" inputMode="decimal" min="0" step="0.01"
              value={maxAmount} onChange={(event) => setMaxAmount(event.target.value)}
            />
          </div>
        </div>
      </Group>

      <Group title="Datas">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor={id + "start"} className="text-xs text-muted-foreground">De</Label>
            <Input
              id={id + "start"} type="date" required value={dates.startDate}
              onChange={(event) => setDates({ ...dates, startDate: event.target.value })}
            />
          </div>
          <div>
            <Label htmlFor={id + "end"} className="text-xs text-muted-foreground">Até</Label>
            <Input
              id={id + "end"} type="date" required min={dates.startDate} value={dates.endDate}
              onChange={(event) => setDates({ ...dates, endDate: event.target.value })}
            />
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          {[3, 6, 12].map((months) => (
            <Button
              key={months}
              type="button"
              variant="outline"
              aria-label={"Últimos " + months + " meses"}
              onClick={() => setDates(lastMonths(months, today))}
              className="h-11 flex-1 px-2 text-[13px] md:h-8"
            >
              {months} meses
            </Button>
          ))}
        </div>
      </Group>

      <Group title="Mostrar só">
        <div className="-my-2">
          <div className="flex min-h-11 items-center justify-between">
            <Label htmlFor={id + "fixed"} className="flex-1 cursor-pointer py-3 font-normal">Fixas</Label>
            <Switch id={id + "fixed"} checked={isFixed} onCheckedChange={setIsFixed} />
          </div>
          <div className="flex min-h-11 items-center justify-between">
            <Label htmlFor={id + "installment"} className="flex-1 cursor-pointer py-3 font-normal">Parceladas</Label>
            <Switch id={id + "installment"} checked={isInstallment} onCheckedChange={setIsInstallment} />
          </div>
        </div>
      </Group>

      {tagOptions.length > 0 && (
        <Group title="Tag">
          <Select value={tag || ALL} onValueChange={(value) => setTag(value === ALL ? "" : value)}>
            <SelectTrigger aria-label="Tag">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todas</SelectItem>
              {tagOptions.map((option) => (
                <SelectItem key={option} value={option}>{option}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Group>
      )}
    </form>
  );
}
