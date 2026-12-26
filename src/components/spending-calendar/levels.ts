import type { DailyDay, DayLevel } from "@/lib/spending-views/daily";
import { formatCurrency } from "@/lib/utils";

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;

/** Do mais claro ao mais forte. O texto escurece ou clareia junto para continuar legível. */
export const LEVEL_CLASS: Record<DayLevel, string> = {
  0: "bg-muted text-muted-foreground",
  1: "bg-primary/[0.14] text-foreground",
  2: "bg-primary/30 text-foreground",
  3: "bg-primary/45 text-foreground",
  4: "bg-primary text-primary-foreground",
};

/** Texto de um dia para leitor de tela e para o título ao passar o mouse. */
export function dayText({ total, count, status }: Pick<DailyDay, "total" | "count" | "status">): string {
  if (status === "outside") return "antes do primeiro lançamento";
  const purchases = `${count} ${count === 1 ? "compra" : "compras"}`;
  if (status === "future") return count > 0 ? `${formatCurrency(total)} já lançados, ${purchases}` : "ainda não chegou";
  if (count === 0) return total === 0 ? "sem gasto" : `${formatCurrency(-total)} em estornos`;
  return `${formatCurrency(total)}, ${purchases}`;
}

const whole = (value: number) => Math.round(value).toLocaleString("pt-BR");

/** Faixa de cada cor em reais. Faixas vazias, quando há poucos valores diferentes, somem. */
export function scaleLabels(scale: number[]): { level: DayLevel; label: string }[] {
  if (scale.length === 0) return [];
  const [low, middle, high] = scale.map(whole);
  const labels: { level: DayLevel; label: string }[] = [
    { level: 1, label: `até ${low}` },
    { level: 2, label: `${low} a ${middle}` },
    { level: 3, label: `${middle} a ${high}` },
    { level: 4, label: `mais de ${high}` },
  ];
  return labels.filter(({ level }) => level === 1 || level === 4 || scale[level - 1] > scale[level - 2]);
}
