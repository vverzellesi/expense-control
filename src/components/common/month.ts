/** Mês de calendário, de 1 a 12, como nas rotas da API. */
export interface MonthValue {
  month: number;
  year: number;
}

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** Nome do mês em minúsculas, para usar no meio de frases. */
export function monthName({ month }: Pick<MonthValue, "month">): string {
  return MONTH_NAMES[month - 1];
}

/** Negativo se a vem antes de b, zero se são o mesmo mês. */
export function compareMonths(a: MonthValue, b: MonthValue): number {
  return a.year * 12 + a.month - (b.year * 12 + b.month);
}

export function shiftMonth({ month, year }: MonthValue, amount: number): MonthValue {
  const index = year * 12 + month - 1 + amount;
  return { month: (((index % 12) + 12) % 12) + 1, year: Math.floor(index / 12) };
}
