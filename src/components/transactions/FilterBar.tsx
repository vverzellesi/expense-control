"use client";

import { useEffect, useRef, useState } from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { ChevronDown, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { CategoryIcon } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import { UNCATEGORIZED_ID, UNCATEGORIZED_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { Category, Origin } from "@/types";
import type { FilterTag, TransactionFilters } from "./filters";

const ALL = "all";
const SEARCH_DELAY_MS = 200;
const CONTROL = "h-11 px-3 text-[13px] md:h-9";

interface FilterSelectProps {
  label: string;
  allLabel: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; icon?: React.ReactNode }[];
}

/** O valor escolhido aparece na etiqueta, então o botão mantém o nome do filtro. */
function FilterSelect({ label, allLabel, value, onChange, options }: FilterSelectProps) {
  const selected = options.find((option) => option.value === value)?.label ?? value;
  return (
    <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? "" : next)}>
      <SelectPrimitive.Trigger
        aria-label={value ? label + ": " + selected : label}
        className={cn(
          CONTROL,
          "flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md border font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-w-[128px] md:flex-none",
          value && "border-foreground/50"
        )}
      >
        {label}
        <ChevronDown className="h-[15px] w-[15px] shrink-0 text-muted-foreground" aria-hidden="true" />
      </SelectPrimitive.Trigger>
      <SelectContent className="max-w-[calc(100vw-40px)]">
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <span className="flex items-center gap-2">
              {option.icon}
              {option.label}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface FilterBarProps {
  filters: TransactionFilters;
  onChange: (patch: Partial<TransactionFilters>, options?: { replace?: boolean }) => void;
  categories: Category[];
  origins: Origin[];
  /** Quantos filtros do painel "Mais filtros" estão ativos. */
  moreCount: number;
  onOpenMore: () => void;
  /** Ausente quando a pessoa não pode lançar. */
  onAdd?: () => void;
}

export function FilterBar({ filters, onChange, categories, origins, moreCount, onOpenMore, onAdd }: FilterBarProps) {
  const [search, setSearch] = useState(filters.search);
  const written = useRef(filters.search);

  // O endereço mudou por fora: voltar do navegador ou remover a etiqueta.
  useEffect(() => {
    if (filters.search === written.current) return;
    written.current = filters.search;
    setSearch(filters.search);
  }, [filters.search]);

  useEffect(() => {
    const next = search.trim();
    if (next === written.current) return;
    const timer = setTimeout(() => {
      written.current = next;
      onChange({ search: next }, { replace: true });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search, onChange]);

  return (
    <div className="flex flex-wrap gap-2">
      <div className="relative min-w-0 flex-[1_0_calc(100%-52px)] md:max-w-[280px] md:flex-[1_1_160px]">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label="Buscar lançamento"
          placeholder="Buscar em todo o histórico"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setSearch("");
          }}
          className={cn(
            "h-11 pl-9 placeholder:text-ellipsis focus-visible:ring-offset-0 md:h-9",
            search ? "pr-10" : "pr-3"
          )}
        />
        {search && (
          <button
            type="button"
            aria-label="Limpar busca"
            onClick={() => setSearch("")}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:w-9"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="order-1 flex min-w-0 flex-1 gap-2 md:order-none md:flex-none">
        <FilterSelect
          label="Categoria"
          allLabel="Todas as categorias"
          value={filters.categoryId}
          onChange={(categoryId) => onChange({ categoryId })}
          options={[
            { value: UNCATEGORIZED_ID, label: UNCATEGORIZED_NAME, icon: <CategoryIcon /> },
            ...categories.map(({ id, name, icon }) => ({
              value: id,
              label: name,
              icon: <CategoryIcon name={name} icon={icon} />,
            })),
          ]}
        />
        <FilterSelect
          label="Conta"
          allLabel="Todas as contas"
          value={filters.origin}
          onChange={(origin) => onChange({ origin })}
          options={origins.map(({ name }) => ({ value: name, label: name }))}
        />
        <Button
          variant="outline"
          onClick={onOpenMore}
          aria-label={moreCount ? "Mais filtros, " + moreCount + " em uso" : "Mais filtros"}
          className={cn(CONTROL, "w-11 shrink-0 gap-2 px-0 md:w-auto md:px-3", moreCount > 0 && "border-foreground/50")}
        >
          <SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span className="hidden md:inline">Mais filtros</span>
        </Button>
      </div>
      {onAdd && (
        <Button
          variant="outline"
          onClick={onAdd}
          aria-label="Adicionar lançamento"
          className={cn(CONTROL, "w-11 shrink-0 gap-2 px-0 md:ml-auto md:w-auto md:px-3")}
        >
          <Plus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span className="hidden md:inline">Adicionar</span>
        </Button>
      )}
    </div>
  );
}

interface FilterTagsProps {
  tags: FilterTag[];
  onRemove: (clear: Partial<TransactionFilters>) => void;
  onClearAll: () => void;
}

/** Filtros em uso. Cada etiqueta remove o seu. */
export function FilterTags({ tags, onRemove, onClearAll }: FilterTagsProps) {
  if (tags.length === 0) return null;
  return (
    <ul aria-label="Filtros em uso" className="flex min-w-0 flex-wrap items-center gap-2">
      {tags.map((tag) => (
        <li key={tag.key} className="min-w-0">
          <button
            type="button"
            aria-label={"Remover filtro " + tag.label}
            onClick={() => onRemove(tag.clear)}
            className="relative flex h-8 max-w-full items-center gap-1.5 rounded-md bg-muted px-2.5 text-[13px] font-medium text-foreground before:absolute before:-inset-x-1 before:-inset-y-1.5 before:content-[''] hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-7"
          >
            <span className="max-w-[240px] truncate">{tag.label}</span>
            <X className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </li>
      ))}
      {tags.length > 1 && (
        <li>
          <button
            type="button"
            onClick={onClearAll}
            className="h-11 rounded-md px-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-7"
          >
            Limpar filtros
          </button>
        </li>
      )}
    </ul>
  );
}
