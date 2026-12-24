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
export interface LookalikeRow {
  key: string;
  name: string;
  /** "jun, ago, set, out e nov" */
  months: string;
  /** "1.950,00 a 2.775,00", em reais. */
  value: string;
}

const amountText = (value: number) => value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Uma linha por conta fixa: o que saiu do dia a dia por parecer pagamento dela. */
export function lookalikeRows({ dayToDay }: ProjectionEstimate, current: MonthValue): LookalikeRow[] {
  const groups = new Map<string, typeof dayToDay.excluded>();
  for (const item of dayToDay.excluded) groups.set(item.recurringId, [...(groups.get(item.recurringId) ?? []), item]);
  return Array.from(groups.entries()).map(([key, items]) => {
    const amounts = items.map(({ amount }) => amount);
    const [min, max] = [Math.min(...amounts), Math.max(...amounts)];
    const months = items.map((item) => {
      const name = monthText(item, current);
      return name.includes(" de ") ? name : name.slice(0, 3);
    });
    return {
      key,
      name: merchantLabel(items[0].recurringDescription),
      months: list(Array.from(new Set(months))),
      value: min === max ? amountText(min) : `${amountText(min)} a ${amountText(max)}`,
    };
  });
}

/** A regra do valor das fixas nos meses futuros, em uma frase. */
export const FIXED_RULE =
  "Cada fixa vale o último pagamento quando os dois últimos meses foram parecidos e a mediana dos três últimos quando o valor varia, contando os boletos sem vínculo que parecem pagamentos dela.";
