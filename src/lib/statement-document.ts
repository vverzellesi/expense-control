import { toBusinessDate } from "./pluggy/dates";

export interface StatementDocument {
  dueDate: string;
  previous: number;
  payments: number;
  carried: number;
  activity: number;
  total: number;
}

/** Somente o resumo impresso. Valores em centavos, sem inferir titular, cartão ou quitação. */
export function parseStatementDocument(text: string): StatementDocument | null {
  const page = text.normalize("NFD").replace(/[\u0300-\u036f\s]/g, "").toLowerCase();
  const dates = Array.from(page.matchAll(/vencimento:(\d{2})\/(\d{2})\/(\d{4})/g));
  if (dates.length !== 1) return null;
  const [, day, month, year] = dates[0];
  const dueDate = toBusinessDate([year, month, day].join("-"));
  if (!dueDate) return null;

  const money = /(?:r\$)?([+-]?\d{1,3}(?:\.\d{3})*,\d{2})/.source;
  const summary = new RegExp([
    "totaldafaturaanterior", money,
    /pagamento(?:sefetuados|efetuadoem\d{2}\/\d{2}\/\d{4})/.source, money,
    "saldofinanciado", money,
    "lancamentosatuais", money,
    "totaldestafatura", money, /(?!\d)/.source,
  ].join(""), "g");
  const matches = Array.from(page.matchAll(summary));
  if (matches.length !== 1) return null;
  const values = matches[0].slice(1).map((s) => Number(s.replace(/[.,]/g, "")));
  const [previous, payments, carried, activity, total] = values;
  if (!values.every(Number.isSafeInteger) || previous + payments !== carried || carried + activity !== total) return null;
  return { dueDate, previous, payments, carried, activity, total };
}

/** O arquivo fica no navegador. Descartar o documento inclusive quando o formato não for reconhecido. */
export async function readStatementDocument(bytes: Uint8Array) {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes, {
    verbosity: 0, isEvalSupported: false, useWorkerFetch: false, disableFontFace: true,
  });
  try {
    const page = await pdf.getPage(1);
    const { items } = await page.getTextContent();
    return parseStatementDocument(items.map(item => "str" in item ? item.str : "").join(""));
  } finally {
    await pdf.destroy();
  }
}
