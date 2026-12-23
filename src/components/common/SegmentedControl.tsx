"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedControlProps<T extends string> {
  /** Nome do grupo para leitores de tela. */
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/**
 * Escolha única entre poucas opções. Usa inputs de rádio, então as setas do
 * teclado funcionam. No celular ocupa a largura toda e rola se não couber.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps<T>) {
  const name = useId();

  return (
    <fieldset
      className={cn(
        "scrollbar-none flex w-full min-w-0 overflow-x-auto rounded-md bg-muted p-0.5 md:w-fit",
        className
      )}
    >
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className={cn(
            "relative flex min-h-10 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-sm px-3 text-[13px] font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring md:min-h-7",
            option.value === value
              ? "border bg-background text-foreground"
              : "border border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
