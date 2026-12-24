import type { ReactNode } from "react";
import { ComparisonBar, Money } from "@/components/common";
import { cn } from "@/lib/utils";
import type { Note } from "./month-view";

const TONES = {
  muted: "text-muted-foreground",
  warning: "font-medium text-warning",
  destructive: "font-medium text-destructive",
};

interface CommitmentRowProps {
  /** Data curta, como "26 dez". */
  date?: string;
  title: string;
  description: string;
  note?: Note | null;
  amount: number;
  /** Avanço das parcelas. */
  progress?: { value: number; max: number };
  selection?: { checked: boolean; disabled: boolean; onChange: () => void };
  onClick?: () => void;
}

/** Data, nome, observação e valor. No celular a observação desce para baixo do nome. */
export function CommitmentRow({ date, title, description, note, amount, progress, selection, onClick }: CommitmentRowProps) {
  const content = (
    <>
      {selection ? (
        <input type="checkbox" {...selection} className="size-4 scroll-my-56 accent-primary focus-visible:outline-ring" />
      ) : (
        <span className="text-[13px] text-muted-foreground">{date}</span>
      )}
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-medium leading-5 md:text-sm" title={title}>{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{description}</span>
        {progress && <ComparisonBar {...progress} className="mt-2 max-w-60" />}
      </span>
      {note && (
        <span
          className={cn(
            "col-start-2 row-start-2 truncate text-xs md:col-start-3 md:row-start-1 md:text-right md:text-[13px]",
            progress && "max-md:mt-1",
            TONES[note.tone]
          )}
        >
          {note.text}
        </span>
      )}
      <span className="col-start-3 row-start-1 text-right text-[15px] font-medium leading-5 md:col-start-4 md:text-sm">
        <Money value={amount} currency={false} />
      </span>
    </>
  );
  const className = cn(
    "grid w-full grid-cols-[52px_minmax(0,1fr)_auto] content-center items-center gap-x-1 py-2 text-left md:grid-cols-[52px_minmax(0,1fr)_150px_100px]",
    progress ? "min-h-[70px]" : "min-h-14 md:min-h-[52px]"
  );

  return (
    <li className="border-t">
      {selection ? (
        <label className={cn(className, selection.disabled ? "cursor-default" : "row-interactive cursor-pointer")}>
          {content}
        </label>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={cn(className, "row-interactive")}>
          {content}
        </button>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
}

/** Título de um grupo da lista, com a soma à direita. */
export function GroupHeader({ children, total, className }: { children: ReactNode; total?: number; className?: string }) {
  return (
    <div
      className={cn(
        "flex min-h-9 items-center justify-between gap-3 border-t py-1 text-[13px] font-medium text-muted-foreground",
        className
      )}
    >
      <span className="flex min-w-0 items-center gap-1">{children}</span>
      {total !== undefined && <Money value={total} currency={false} />}
    </div>
  );
}
