/**
 * Separa assinatura de conta fixa. Só é assinatura o que tem evidência na descrição: um
 * serviço conhecido (RECURRING_PATTERNS) ou a palavra "assinatura". Na dúvida é fixa.
 *
 * Precedência: termo de conta fixa > telefonia, pedágio ou seguro > serviço de assinatura
 * > palavra "assinatura" > fixa.
 */
import { RECURRING_PATTERNS } from "@/lib/categorizer";

export type RecurringKind = "subscription" | "fixed";

export type ClassificationReason =
  | "KNOWN_SERVICE"
  | "DECLARED"
  | "FIXED_BILL"
  | "NON_SUBSCRIPTION_SERVICE"
  | "AMBIGUOUS_NAME"
  | "UNKNOWN_SERVICE";

export interface Classification {
  kind: RecurringKind;
  reason: ClassificationReason;
  /** Explicação pronta para exibir. */
  message: string;
  /** Nome do serviço em RECURRING_PATTERNS, quando reconhecido. */
  service: string | null;
}

interface ServiceRule {
  /** Exigido quando o padrão do categorizador também casa com outros nomes. */
  confirm?: RegExp;
  /** Marca com vários produtos: o nome sozinho não prova que é o mesmo serviço. */
  multipleProducts?: boolean;
}

const SUBSCRIPTION_SERVICES = new Map<string, ServiceRule>([
  ["Netflix", {}],
  ["Spotify", {}],
  ["Amazon Prime", {}],
  ["Prime Video", {}],
  ["Disney+", {}],
  ["HBO Max", {}],
  ["iFood", { confirm: /\bIFOOD\s*CLUBE?\b/ }],
  ["Google One", { multipleProducts: true }],
  ["Apple", { multipleProducts: true }],
  ["ChatGPT", { multipleProducts: true }],
  ["YouTube Premium", {}],
  ["Deezer", {}],
  ["Paramount+", {}],
  ["Globoplay", {}],
  ["Star+", { confirm: /\bSTAR\s*(?:\+|PLUS\b)/ }],
  ["Twitch", { multipleProducts: true }],
  ["PlayStation", { multipleProducts: true }],
  ["Xbox", {}],
  ["Nintendo", { multipleProducts: true }],
  ["Dropbox", {}],
  ["Microsoft 365", {}],
  ["Adobe", { multipleProducts: true }],
  ["Canva", { confirm: /\bCANVA\b/ }],
  ["Notion", { confirm: /\bNOTION\b/ }],
  ["GitHub", { multipleProducts: true }],
  ["Headspace", {}],
  ["Calm", { confirm: /\bCALM\b/ }],
  ["Duolingo", {}],
  ["Wellhub", {}],
  ["Rappi Prime", {}],
  ["Uber One", {}],
]);

/** Telefonia, pedágio e seguro: recorrentes, mas não são assinatura. */
const NON_SUBSCRIPTION_SERVICES = new Set(["Sem Parar", "Veloe", "Claro", "Vivo", "Tim", "Oi", "Nubank Vida", "Seguro"]);

const FIXED_BILL =
  /\b(?:ALUGUEL|CONDOMINIO|IPTU|IPVA|ENERGIA|LUZ|ELETRIC\w*|AGUA|ESGOTO|GAS|INTERNET|BANDA LARGA|FIBRA|TELEFON\w*|CELULAR|SEGURO|PLANO DE SAUDE|CONSORCIO|FINANCIAMENTO|EMPRESTIMO|ESCOLA|FACULDADE)\b/;
const DECLARED = /\bASSINATURA\b/;

const CONSUMPTION =
  /\b(?:ENERGIA|LUZ|ELETRIC\w*|AGUA|ESGOTO|SANEAMENTO|GAS|ENEL|LIGHT|CEMIG|COPEL|CPFL|CELESC|ENERGISA|EQUATORIAL|NEOENERGIA|ELEKTRO|SABESP|CEDAE|COPASA|SANEPAR|CAESB|EMBASA|COMPESA|CORSAN|COMGAS|NATURGY|SEM\s*PARAR|VELOE)\b/;

export function normalizeDescription(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
}

// Exige início de palavra: sem isso "ULTIMATE" casa com "TIM".
const PATTERNS = RECURRING_PATTERNS.map(({ pattern, name }) => ({
  name,
  pattern: new RegExp("(?<![A-Z0-9])(?:" + pattern.source + ")", "i"),
}));

export const isServiceClassified = (name: string) => SUBSCRIPTION_SERVICES.has(name) || NON_SUBSCRIPTION_SERVICES.has(name);

export const hasMultipleProducts = (service: string) => !!SUBSCRIPTION_SERVICES.get(service)?.multipleProducts;

/** Conta que varia com o uso, em que mudança de valor não é reajuste de preço. */
export function isConsumptionBill(description: string, categoryName?: string | null): boolean {
  return CONSUMPTION.test(normalizeDescription(description)) || CONSUMPTION.test(normalizeDescription(categoryName ?? ""));
}

export function classifyRecurring(description: string): Classification {
  const text = normalizeDescription(description);

  const bill = text.match(FIXED_BILL);
  if (bill) {
    return {
      kind: "fixed",
      reason: "FIXED_BILL",
      message: "A descrição contém “" + bill[0].toLowerCase() + "”, termo de conta fixa.",
      service: null,
    };
  }

  const found = PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
  const other = found.find((name) => NON_SUBSCRIPTION_SERVICES.has(name));
  if (other) {
    return {
      kind: "fixed",
      reason: "NON_SUBSCRIPTION_SERVICE",
      message: other + " é telefonia, pedágio ou seguro, tratado como conta fixa.",
      service: other,
    };
  }

  const service = found.find((name) => {
    const rule = SUBSCRIPTION_SERVICES.get(name);
    return rule && (!rule.confirm || rule.confirm.test(text));
  });
  if (service) {
    return { kind: "subscription", reason: "KNOWN_SERVICE", message: "Serviço de assinatura reconhecido: " + service + ".", service };
  }
  if (DECLARED.test(text)) {
    return { kind: "subscription", reason: "DECLARED", message: "A descrição informa que é uma assinatura.", service: null };
  }
  if (found.length > 0) {
    return {
      kind: "fixed",
      reason: "AMBIGUOUS_NAME",
      message: "O nome lembra " + found[0] + ", mas não confirma a assinatura. Tratada como conta fixa.",
      service: null,
    };
  }
  return {
    kind: "fixed",
    reason: "UNKNOWN_SERVICE",
    message: "Não corresponde a nenhum serviço de assinatura conhecido. Tratada como conta fixa.",
    service: null,
  };
}
