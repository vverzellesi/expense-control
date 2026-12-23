"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { CategoryIcon, DetailPanel } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PopoverContent } from "@/components/ui/popover";
import { useMediaQuery } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import type { Category } from "@/types";
import { normalizeText } from "./ledger";

interface CategoryPickerProps {
  /** Elemento que abriu a lista. Null fecha. */
  anchor: HTMLElement | null;
  /** Nome do lançamento, para dar contexto no celular. */
  description: string;
  categories: Category[];
  failed: boolean;
  onRetry: () => void;
  onSelect: (category: Category) => void;
  onClose: () => void;
}

/** Uma só instância atende a lista toda: ao lado da linha no computador, folha no celular. */
export function CategoryPicker({ anchor, description, onClose, ...props }: CategoryPickerProps) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const anchorRef = useRef<HTMLElement | null>(null);
  if (anchor) anchorRef.current = anchor;
  const onOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  if (!isDesktop) {
    return (
      <DetailPanel open={!!anchor} onOpenChange={onOpenChange} title="Escolher categoria" description={description}>
        <CategoryOptions {...props} />
      </DetailPanel>
    );
  }

  return (
    <PopoverPrimitive.Root open={!!anchor} onOpenChange={onOpenChange}>
      <PopoverPrimitive.Anchor virtualRef={anchorRef as React.RefObject<HTMLElement>} />
      <PopoverContent
        align="start"
        aria-label={"Categoria de " + description}
        className="w-64 p-1"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // Depois de escolher, o foco já foi para o próximo lançamento.
          if (document.activeElement === document.body) anchorRef.current?.focus();
        }}
      >
        <CategoryOptions {...props} compact />
      </PopoverContent>
    </PopoverPrimitive.Root>
  );
}

function CategoryOptions({
  categories,
  failed,
  onRetry,
  onSelect,
  compact,
}: Pick<CategoryPickerProps, "categories" | "failed" | "onRetry" | "onSelect"> & { compact?: boolean }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const options = useMemo(() => {
    const text = normalizeText(query);
    return categories.filter(({ name }) => normalizeText(name).includes(text));
  }, [categories, query]);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
  }, [active]);

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (options.length) setActive((active + step + options.length) % options.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (options[active]) onSelect(options[active]);
    }
  }

  if (failed && categories.length === 0) {
    return (
      <div className="p-2 text-sm">
        <p className="mb-2">Não foi possível carregar as categorias.</p>
        <Button variant="outline" size="sm" onClick={onRetry}>Tentar de novo</Button>
      </div>
    );
  }

  return (
    <>
      <Input
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={options[active] ? listId + options[active].id : undefined}
        aria-label="Buscar categoria"
        autoComplete="off"
        placeholder="Buscar categoria"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          compact
            ? "h-9 border-0 px-2.5 focus-visible:ring-0 focus-visible:ring-offset-0"
            : "mb-2 h-11 focus-visible:ring-offset-0"
        )}
      />
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Categorias"
        className={cn(compact && "max-h-72 overflow-y-auto border-t pt-1")}
      >
        {options.map((category, index) => (
          <li
            key={category.id}
            id={listId + category.id}
            role="option"
            aria-selected={index === active}
            onPointerMove={() => compact && setActive(index)}
            onClick={() => onSelect(category)}
            className={cn(
              "flex cursor-pointer items-center gap-2.5 text-sm",
              compact ? "min-h-9 rounded-md px-2.5" : "min-h-12 border-t text-[15px]",
              compact && index === active && "bg-muted"
            )}
          >
            <CategoryIcon name={category.name} icon={category.icon} />
            <span className="truncate">{category.name}</span>
          </li>
        ))}
      </ul>
      {options.length === 0 && (
        <p className="px-2.5 py-3 text-sm text-muted-foreground">Nenhuma categoria com esse nome.</p>
      )}
    </>
  );
}
