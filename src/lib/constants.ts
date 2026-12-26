export const MONTH_LABELS = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
] as const;

/**
 * Meses anteriores que formam o costume por dia da semana e a escala de cor do calendário.
 * Fica aqui porque a tela também usa, e daily.ts depende de código do servidor.
 */
export const HABIT_MONTHS = 3;

/** Linha de gastos sem categoria nas respostas da API e no filtro categoryId. */
export const UNCATEGORIZED_ID = "uncategorized";
export const UNCATEGORIZED_NAME = "Sem categoria";
export const UNCATEGORIZED_COLOR = "#9CA3AF";
