import { compareMonths, monthName, shiftMonth, type MonthValue } from "@/components/common/month";
import { merchantLabel } from "@/lib/merchant-display";
import { formatCurrency } from "@/lib/utils";
import type { InstallmentEnd } from "@/lib/projection-estimate";
import type { MonthProjection, ProjectionEstimate } from "@/types";

/** "janeiro", ou "janeiro de 2028" quando só o nome deixaria dúvida sobre o ano. */
export function monthText(month: MonthValue, reference: MonthValue): string {
  return Math.abs(compareMonths(month, reference)) > 11 ? `${monthName(month)} de ${month.year}` : monthName(month);
}

const list = (parts: string[]) =>
  parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;

/** A conta do mês estimado em uma frase. */
export function balanceSentence(month: MonthProjection, estimate: ProjectionEstimate): string {
  const parts = [`${formatCurrency(month.recurringExpenses)} em fixas`];
  if (month.installmentsTotal > 0) parts.push(`${formatCurrency(month.installmentsTotal)} em parcelas`);
  const hasEstimate = estimate.dayToDay.amount !== null;
  if (hasEstimate) parts.push(`${formatCurrency(month.dayToDayEstimate)} de dia a dia, que é estimativa`);
  const sentence = `Renda de ${formatCurrency(month.totalIncome)} menos ${list(parts)}.`;
  return hasEstimate ? sentence : `${sentence} O gasto do dia a dia não entra.`;
}

/** Do que é feito o dia a dia, ou por que ele não foi estimado. */
export function dayToDayNote({ dayToDay }: ProjectionEstimate, current: MonthValue): string {
  const count = dayToDay.months.length;
  if (dayToDay.amount === null) {
    const have = count === 0 ? "ainda não há nenhum" : count === 1 ? "há 1" : `há ${count}`;
    return `Sem estimativa do dia a dia. Ela precisa de ${dayToDay.minimumMonths} meses fechados com lançamentos, e ${have}. Por isso a sobra sai maior do que deve ser.`;
  }
  const first = dayToDay.months[0];
  const last = dayToDay.months[count - 1];
  return `Dia a dia é a mediana do que você gastou fora de fixas e parcelas nos ${count} últimos meses fechados, de ${monthText(first, current)} a ${monthText(last, current)}.`;
}

export function incomeNote({ income }: ProjectionEstimate): string {
  if (income.source === "recurring") return "A renda soma as receitas recorrentes cadastradas. Entradas únicas não se repetem e ficam de fora.";
  if (income.source === "fixed") {
    return `Não há receita recorrente cadastrada, então a renda é a mediana das receitas marcadas como fixas nos ${income.months.length} últimos meses fechados. Entradas únicas ficam de fora.`;
  }
  return "Não há receita que se repete, nem cadastrada como recorrente nem marcada como fixa. Por isso a renda prevista é zero. Entradas únicas não se repetem e ficam de fora.";
}

/** "Termina em março, libera em abril", como em Compromissos. */
export function endText(end: InstallmentEnd, current: MonthValue): string {
  const release = shiftMonth(end, 1);
  return `Termina em ${monthText(end, current)}, libera em ${monthText(release, current)}`;
}

/** Quantos lançamentos saíram do dia a dia por parecerem uma fixa já cadastrada, com nome e valor. */
export function lookalikeNote({ dayToDay }: ProjectionEstimate, current: MonthValue): string | null {
  const { excluded } = dayToDay;
  if (excluded.length === 0) return null;
  const groups = new Map<string, typeof excluded>();
  for (const item of excluded) groups.set(item.recurringId, [...(groups.get(item.recurringId) ?? []), item]);
  const parts = Array.from(groups.values()).map((items) => {
    const amounts = items.map(({ amount }) => amount);
    const [min, max] = [Math.min(...amounts), Math.max(...amounts)];
    const value = min === max ? formatCurrency(min) : `de ${formatCurrency(min)} a ${formatCurrency(max)}`;
    const when = items.length === 1 ? `em ${monthText(items[0], current)}` : `em ${items.length} meses`;
    return `${merchantLabel(items[0].recurringDescription)} (${value} ${when})`;
  });
  const count = excluded.length;
  const lead = count === 1
    ? "1 lançamento ficou fora do dia a dia por parecer o pagamento de uma conta fixa já cadastrada"
    : `${count} lançamentos ficaram fora do dia a dia por parecerem o pagamento de uma conta fixa já cadastrada`;
  return `${lead}: ${list(parts)}.`;
}
