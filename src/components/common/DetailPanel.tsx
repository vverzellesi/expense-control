"use client";

import { useRef, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DetailPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Ações presas no rodapé do painel. */
  footer?: ReactNode;
  className?: string;
}

/**
 * Detalhe sobre a página: painel de 400 px à direita no computador e folha que
 * sobe de baixo no celular. Prende o foco, fecha com Esc e devolve o foco.
 */
export function DetailPanel({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: DetailPanelProps) {
  const openedFrom = useRef<HTMLElement | null>(null);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/40" />
        <DialogPrimitive.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          // O painel é aberto por estado, sem Dialog.Trigger, então a devolução do
          // foco a quem o abriu precisa ser feita aqui.
          onOpenAutoFocus={() => {
            openedFrom.current = document.activeElement as HTMLElement | null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            openedFrom.current?.focus();
          }}
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] animate-panel-bottom-in flex-col rounded-t-lg border-t bg-popover text-popover-foreground shadow-float focus:outline-none",
            "md:inset-x-auto md:inset-y-0 md:right-0 md:max-h-none md:w-[400px] md:animate-panel-right-in md:rounded-none md:border-l md:border-t-0",
            className
          )}
        >
          <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-4 md:px-6 md:pt-6">
            <div className="min-w-0">
              <DialogPrimitive.Title className="page-title truncate">{title}</DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              aria-label="Fechar"
              className="-mr-3 -mt-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <X className="h-[18px] w-[18px]" />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[calc(20px+env(safe-area-inset-bottom))] md:px-6">
            {children}
          </div>
          {footer && (
            <div className="shrink-0 border-t px-5 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 md:px-6">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
