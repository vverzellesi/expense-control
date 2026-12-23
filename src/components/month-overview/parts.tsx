import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/common";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Seção sem linha no topo: a primeira linha da lista já separa o título. */
export function Block({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      <div className="mb-1.5 flex min-h-7 items-center justify-between gap-4">
        <h2 className="section-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="-my-2 flex min-h-11 shrink-0 items-center gap-0.5 rounded-md text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:my-0 md:min-h-7"
    >
      {children}
      <ChevronRight className="h-[15px] w-[15px]" aria-hidden="true" />
    </Link>
  );
}

export function LoadError({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div role="alert" className="border-t">
      <EmptyState
        title={title}
        description="Confira a conexão e tente de novo."
        action={
          <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-8" onClick={onRetry}>
            Tentar de novo
          </Button>
        }
      />
    </div>
  );
}

export function RowsSkeleton({ rows, label }: { rows: number; label: string }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex h-14 items-center justify-between gap-6 border-t md:h-[42px]">
          <span className="h-3 w-2/5 animate-pulse rounded-sm bg-muted" />
          <span className="h-3 w-16 animate-pulse rounded-sm bg-muted" />
        </div>
      ))}
    </div>
  );
}
