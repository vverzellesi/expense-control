import { cn } from "@/lib/utils";

const FORMATTER = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const SIZES = {
  inline: { value: "", currency: "mr-1", cents: "" },
  detail: {
    value: "text-[28px] font-semibold leading-9 tracking-[-0.025em] md:text-[32px] md:leading-10",
    currency: "mr-1.5 text-base font-medium tracking-normal md:text-lg",
    cents: "text-base tracking-[-0.02em] md:text-lg",
  },
  hero: {
    value:
      "text-[42px] font-semibold leading-[50px] tracking-[-0.035em] md:text-5xl md:leading-[56px]",
    currency: "mr-2 text-xl font-medium tracking-normal md:text-[22px]",
    cents: "text-[23px] tracking-[-0.02em] md:text-[26px]",
  },
} as const;

export interface MoneyProps {
  /** Valor em reais. */
  value: number;
  /** hero: número principal da tela. detail: número de um detalhe. */
  size?: keyof typeof SIZES;
  /** Mostra "R$". Em listas, desligue e escreva "Valor (R$)" no título da coluna. */
  currency?: boolean;
  /** auto: só o menos. always: + e −, para diferenças e entradas. never: valor absoluto. */
  sign?: "auto" | "always" | "never";
  className?: string;
}

/** Valor em reais com "R$" e centavos em cinza. Nunca quebra a linha. */
export function Money({
  value,
  size = "inline",
  currency = true,
  sign = "auto",
  className,
}: MoneyProps) {
  const cents = Math.round(value * 100);
  const [integer, fraction] = FORMATTER.format(Math.abs(cents) / 100).split(",");
  const styles = SIZES[size];
  const symbol =
    sign === "never" || cents === 0 ? "" : cents < 0 ? "−" : sign === "always" ? "+" : "";

  return (
    <span className={cn("whitespace-nowrap tabular-nums", styles.value, className)}>
      {symbol && <span>{symbol}{"\u202F"}</span>}
      {currency && (
        <span className={cn("text-muted-foreground", styles.currency)}>R$</span>
      )}
      {integer}
      <span className={cn("font-normal text-muted-foreground", styles.cents)}>,{fraction}</span>
    </span>
  );
}
