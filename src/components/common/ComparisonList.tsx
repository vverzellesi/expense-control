import * as React from "react";
import Link from "next/link";
import { cn, formatCurrency } from "@/lib/utils";
import { Money } from "./Money";

const percentOf = (value: number, max: number) =>
  max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;

interface ComparisonBarProps {
  value: number;
  /** Valor que ocupa 100% da trilha. Use o mesmo em todas as barras da lista. */
  max: number;
  /** Período anterior, mostrado como um traço vertical. */
  previous?: number | null;
  className?: string;
}

/** Barra decorativa: o valor precisa estar escrito ao lado. */
export function ComparisonBar({ value, max, previous, className }: ComparisonBarProps) {
  return (
    <span
      className={cn("relative block h-1 rounded-sm bg-chart-track", className)}
      aria-hidden="true"
    >
      <span
        data-testid="comparison-bar-value"
        className="absolute inset-y-0 left-0 rounded-sm bg-chart-current"
        style={{ width: `${percentOf(value, max)}%` }}
      />
      {previous != null && previous > 0 && (
        <span
          data-testid="comparison-bar-previous"
          className="absolute -top-1 h-3 w-0.5 -translate-x-px rounded-[1px] bg-foreground/55"
          style={{ left: `${percentOf(previous, max)}%` }}
        />
      )}
    </span>
  );
}

export interface ComparisonItem {
  id: string;
  name: string;
  /** Nome inteiro quando name foi encurtado. Vai no título e para leitor de tela. */
  fullName?: string;
  value: number;
  /** null ou ausente quando não houve gasto no período anterior. */
  previous?: number | null;
  /** Normalmente <CategoryIcon />. */
  icon?: React.ReactNode;
  href?: string;
  /** Substitui a barra, como "Revisar 3 lançamentos" em Sem categoria. */
  note?: React.ReactNode;
  /** Quantidade na coluna de countLabel. */
  count?: number;
}

export interface ComparisonListProps {
  /** Na ordem em que devem aparecer. */
  items: ComparisonItem[];
  /** Título da primeira coluna. */
  nameLabel?: string;
  /** Legenda da marca, como "novembro até o dia 23". Liga a comparação. */
  previousLabel?: string;
  /** Título da coluna de diferença, como "Contra nov.". */
  differenceLabel?: string;
  /** Base do percentual. O padrão é a soma dos itens. */
  total?: number;
  /** Mostra a coluna de quantidade em blocos largos, como "Lançamentos". Pede previousLabel. */
  countLabel?: string;
  /** Texto no lugar de "0,00" quando os dois períodos têm o mesmo valor, como "igual". */
  sameLabel?: string;
  /** Desligue para tirar "Do total" e dar mais espaço às barras. */
  showShare?: boolean;
  /** Ignorado nos itens com href. */
  onSelect?: (id: string) => void;
  className?: string;
}

/**
 * Lista com barras na mesma escala, no lugar da rosca. Em blocos estreitos cada
 * item ocupa duas linhas e o percentual sai.
 */
export function ComparisonList({
  items,
  nameLabel = "Categoria",
  previousLabel,
  differenceLabel = "Diferença",
  total,
  countLabel,
  sameLabel,
  showShare = true,
  onSelect,
  className,
}: ComparisonListProps) {
  const compare = previousLabel !== undefined;
  const hasIcons = items.some((item) => item.icon);
  const max = Math.max(
    0,
    ...items.map((item) => Math.max(item.value, compare ? (item.previous ?? 0) : 0))
  );
  const base = total ?? items.reduce((sum, item) => sum + item.value, 0);
  const showCount = countLabel !== undefined && compare && showShare;
  const rowData = {
    "data-compare": compare,
    "data-icons": hasIcons,
    ...(showCount && { "data-count": true }),
    ...(!showShare && { "data-share": false }),
  };

  const legend = compare && (
    <span className="flex items-center gap-[7px]">
      <span className="h-3 w-0.5 rounded-[1px] bg-foreground/55" />
      {previousLabel}
    </span>
  );

  return (
    <div className={cn("comparison-list min-w-0", className)}>
      <div aria-hidden="true" className="text-xs text-muted-foreground">
        {legend && (
          <div className={cn("comparison-narrow pb-2", hasIcons && "pl-[34px]")}>{legend}</div>
        )}
        <div className="comparison-wide">
          <div {...rowData} className="comparison-row !min-h-[30px]">
            <span className={cn("row-start-1", hasIcons ? "col-start-1 col-end-3" : "[grid-area:name]")}>
              {nameLabel}
            </span>
            <span className="[grid-area:bar] pl-1">{legend}</span>
            {showCount && <span className="text-right [grid-area:count]">{countLabel}</span>}
            {showShare && <span className="text-right [grid-area:share]">Do total</span>}
            {compare && <span className="text-right [grid-area:diff]">{differenceLabel}</span>}
            <span className="text-right [grid-area:value]">Valor (R$)</span>
          </div>
        </div>
      </div>

      <ul>
        {items.map((item) => {
          const content = (
            <>
              {hasIcons && <span className="[grid-area:icon]">{item.icon}</span>}
              <span
                className="truncate text-[15px] font-medium leading-5 [grid-area:name] md:text-sm"
                title={item.fullName ?? item.name}
              >
                {item.fullName && item.fullName !== item.name ? (
                  <>
                    <span aria-hidden="true">{item.name}</span>
                    <span className="sr-only">{item.fullName}</span>
                  </>
                ) : (
                  item.name
                )}
              </span>
              <span className="comparison-bar">
                {item.note ? (
                  <span className="block text-pretty text-[13px] font-medium leading-[18px] text-warning">
                    {item.note}
                  </span>
                ) : (
                  <ComparisonBar
                    value={item.value}
                    max={max}
                    previous={compare ? item.previous : null}
                  />
                )}
              </span>
              {showCount && (
                <span className="comparison-wide text-right text-[13px] tabular-nums text-muted-foreground [grid-area:count]">
                  {item.count}
                </span>
              )}
              {showShare && (
                <span className="comparison-wide text-right text-[13px] text-muted-foreground [grid-area:share]">
                  {base > 0 ? `${Math.round((item.value / base) * 100)}%` : "0%"}
                </span>
              )}
              {compare && (
                <span className="text-right text-xs text-muted-foreground [grid-area:diff] md:text-[13px]">
                  {item.previous != null ? (
                    <>
                      {sameLabel && Math.abs(item.value - item.previous) < 0.005 ? (
                        sameLabel
                      ) : (
                        <Money
                          value={item.value - item.previous}
                          currency={false}
                          sign="always"
                        />
                      )}
                      <span className="sr-only">
                        {`, ${previousLabel}: ${formatCurrency(item.previous)}`}
                      </span>
                    </>
                  ) : (
                    !item.note && "novo"
                  )}
                </span>
              )}
              <span className="text-right text-[15px] font-medium leading-5 [grid-area:value] md:text-sm">
                <Money value={item.value} currency={false} />
              </span>
            </>
          );
          const interactive = "row-interactive w-full text-left";

          return (
            <li key={item.id} className="border-t">
              {item.href ? (
                <Link {...rowData} href={item.href} className={cn("comparison-row", interactive)}>
                  {content}
                </Link>
              ) : onSelect ? (
                <button
                  {...rowData}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className={cn("comparison-row", interactive)}
                >
                  {content}
                </button>
              ) : (
                <div {...rowData} className="comparison-row">
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
