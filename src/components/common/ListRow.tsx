import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Lista com uma linha de 1 px entre os itens. Use com ListRow. */
export function List({ className, ...props }: React.HTMLAttributes<HTMLUListElement>) {
  return <ul className={className} {...props} />;
}

export interface ListRowProps {
  title: React.ReactNode;
  /** Segunda linha, em cinza. */
  description?: React.ReactNode;
  /** Ícone (CategoryIcon) ou data curta, como "26 dez". */
  leading?: React.ReactNode;
  /** Normalmente <Money currency={false} />. Aparece sempre inteiro. */
  value?: React.ReactNode;
  valueDescription?: React.ReactNode;
  /** Abre outra tela. */
  href?: string;
  /** Abre o painel de detalhe. Ignorado quando há href. */
  onClick?: () => void;
  /** Controles próprios, como Switch. Ficam fora da área clicável da linha. */
  actions?: React.ReactNode;
  className?: string;
}

export function ListRow({
  title,
  description,
  leading,
  value,
  valueDescription,
  href,
  onClick,
  actions,
  className,
}: ListRowProps) {
  const content = (
    <>
      {leading && (
        <span
          className={cn(
            "flex shrink-0 items-center text-[13px] text-muted-foreground",
            typeof leading === "string" ? "w-11" : "w-5"
          )}
        >
          {leading}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium leading-5 md:text-sm">{title}</span>
        {description && (
          <span className="block truncate text-xs text-muted-foreground">{description}</span>
        )}
      </span>
      {(value || valueDescription) && (
        <span className="shrink-0 text-right">
          <span className="block text-[15px] font-medium leading-5 md:text-sm">{value}</span>
          {valueDescription && (
            <span className="block text-xs text-muted-foreground">{valueDescription}</span>
          )}
        </span>
      )}
    </>
  );
  const rowClass = cn(
    "flex min-h-14 w-full min-w-0 items-center gap-3 py-2 text-left",
    description || valueDescription ? "md:min-h-[52px]" : "md:min-h-[42px]",
    (href || onClick) && "row-interactive"
  );

  return (
    <li className={cn("flex items-center gap-3 border-t", className)}>
      {href ? (
        <Link href={href} className={rowClass}>
          {content}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={rowClass}>
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </li>
  );
}
