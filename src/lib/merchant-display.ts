import { stripInstallmentMarker } from "@/lib/merchant-normalizer";

/**
 * Nome de exibição de um lançamento. Só para mostrar na tela: regras de categoria,
 * agrupamentos e duplicidade continuam usando normalizeMerchant e a descrição original.
 */

export const UNNAMED_CARD_PURCHASE_LABEL = "Compra no cartão sem nome";

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const CARD_BRANDS = "mastercard|master card|master|visa|elo|amex|american express|hipercard|hiper|diners|diners club|cabal";
const UNNAMED_CARD_PURCHASE = new RegExp(
  "^compra" +
    "(?: (?:a vista|parcelad[ao]|no credito|no debito|credito|debito))?" +
    "(?: (?:sem|com) juros)?" +
    "(?: (?:no )?cartao)?" +
    `(?: (?:${CARD_BRANDS}))?$`
);

/**
 * "Compra a Vista sem Juros MasterCard" e textos parecidos da bandeira: a compra veio sem o
 * nome do estabelecimento. Pode ser provisória ou já confirmada, porque às vezes o banco nunca
 * informa o nome. Quem sabe que ela é provisória (isPendingCardEntry) pode dizer isso na tela.
 */
export function isUnnamedCardPurchase(description: string): boolean {
  const text = fold(description);
  return text !== "compra" && UNNAMED_CARD_PURCHASE.test(text);
}

// Intermediadores de pagamento: o nome do estabelecimento vem depois do asterisco.
const INTERMEDIARIES = [
  "PAYPAL", "IFD", "IFOOD", "MP", "MERCADOPAGO", "MERCPAGO", "PICPAY", "ASAAS", "HTM", "HOTMART", "EBN", "EBANX",
  "DL", "DLOCAL", "PAG", "PAGS", "PAGSEGURO", "PG", "SUMUP", "SUM", "ZP", "IUGU", "PAGARME", "KIWIFY", "EDUZZ",
  "STONE", "CIELO", "GETNET", "EC",
];
const INTERMEDIARY_PREFIX = new RegExp(`^(?:${INTERMEDIARIES.join("|")})\\s*\\*\\s*`, "i");

// Marcas que vêm antes do asterisco com o serviço depois, como "UBER *TRIP".
const BRANDS = new Set(["UBER", "AMAZON", "NETFLIX", "SPOTIFY", "AIRBNB", "RAPPI"]);
const compact = (text: string) => text.toUpperCase().replace(/[^A-Z0-9À-ÖØ-Þ]/g, "");

/**
 * "LOJA*LOJA EXEMPLO" vira "LOJA EXEMPLO" e "MERCADOLIVRE*MERCADOLI" vira "MERCADOLIVRE": o que
 * vem depois do asterisco repete ou abrevia o que vem antes. "UBER *TRIP" vira "UBER". Fora
 * desses casos, os dois lados ficam.
 */
function mergeAsterisk(text: string): string {
  const parts = text.split("*");
  if (parts.length !== 2) return text;
  const [before, after] = parts.map((part) => part.trim());
  const [a, b] = [compact(before), compact(after)];
  if (a.length < 2) return text;
  if (!b) return before;
  if (b.startsWith(a)) return after;
  if (b.length >= 3 && a.startsWith(b)) return before;
  if (BRANDS.has(a)) return before;
  return text;
}

// CNPJ no começo do nome, inteiro ("12.345.678/0001-90") ou só a raiz ("12.345.678").
const LEADING_CNPJ = /^(?:\d{2}\.\d{3}\.\d{3}(?:\/\d{4}-?\d{2})?|\d{8}(?:\d{6})?)\s+/;

// Códigos de país que as bandeiras colocam no fim da descrição.
const COUNTRY = /^(?:BRA|BR|USA|US|EUA|GBR|GB|IRL|IE|NLD|NL|LUX|LU|SGP|SG|CAN|DEU|FRA|ESP|PRT|ITA|CHE|AUS|MEX|ARG|CHL|URY|JPN|CHN|HKG)$/;

// Cidades que aparecem depois do nome do estabelecimento. Só são removidas quando há o país no fim.
const CITIES = [
  "SAO PAULO", "S PAULO", "SAO PAUL", "RIO DE JANEIRO", "RIO DE JANEIR", "R DE JANEIRO", "BELO HORIZONTE", "BELO HORIZONT",
  "BRASILIA", "CAMPINAS", "CURITIBA", "PORTO ALEGRE", "SALVADOR", "RECIFE", "FORTALEZA", "FLORIANOPOLIS", "FLORIANOPOLI",
  "GOIANIA", "MANAUS", "BELEM", "VITORIA", "NATAL", "SANTOS", "OSASCO", "BARUERI", "GUARULHOS", "SANTO ANDRE",
  "SAO BERNARDO", "SAO BERNARDO DO", "SAO CAETANO", "SAO CAETANO DO", "SAO JOSE", "SAO JOSE DOS C", "JUNDIAI", "SOROCABA",
  "RIBEIRAO PRETO", "RIBEIRAO PRET", "NITEROI", "JOAO PESSOA", "MACEIO", "ARACAJU", "TERESINA", "CUIABA", "CAMPO GRANDE",
  "LONDRINA", "MARINGA", "JOINVILLE", "BLUMENAU", "UBERLANDIA", "CONTAGEM", "COTIA", "TABOAO DA SERRA", "ITU", "VALINHOS",
  "VINHEDO", "INDAIATUBA", "PIRACICABA", "SAO CARLOS", "TAUBATE", "MOGI DAS CRUZES", "MOGI DAS CRUZ", "PRAIA GRANDE",
  "LOS ANGELES", "SAN FRANCISCO", "SAN FRANCISC", "SAN JOSE", "NEW YORK", "SEATTLE", "MOUNTAIN VIEW", "MOUNTAIN VIE",
  "CUPERTINO", "MENLO PARK", "PALO ALTO", "WILMINGTON", "DOVER", "MIAMI", "ORLANDO", "LONDON", "LONDRES", "DUBLIN",
  "AMSTERDAM", "LUXEMBOURG", "LUXEMBURGO", "SINGAPORE", "SINGAPURA", "TORONTO", "PARIS", "BERLIN", "MADRID", "LISBOA",
  "LISBON", "INTERNET",
].map((city) => city.split(" "));

const removeLocation = (words: string[]): string[] => {
  const country = words[words.length - 1].toUpperCase();
  if (words.length < 2 || !COUNTRY.test(country)) return words;
  let rest = words.slice(0, -1);
  // Telefone ou identificador numérico antes do país.
  while (rest.length > 1 && /^[\d+()\-.]{7,}$/.test(rest[rest.length - 1])) rest = rest.slice(0, -1);
  const upper = rest.map((word) => word.toUpperCase());
  const city = CITIES.filter((parts) => parts.length < upper.length)
    .sort((a, b) => b.length - a.length)
    .find((parts) => parts.every((part, i) => upper[upper.length - parts.length + i] === part));
  if (city) return rest.slice(0, rest.length - city.length);
  // "BR" e "US" sozinhos podem ser parte do nome, como em "POSTO BR".
  return country.length === 2 ? words : rest;
};

// Palavras que ficam em maiúsculas: siglas comuns e códigos.
const ACRONYMS = new Set([
  "SA", "S/A", "EPP", "MEI", "BR", "SP", "RJ", "MG", "RS", "SC", "DF", "USA", "EUA", "UK", "TV", "PJ", "PF", "CPF",
  "CNPJ", "IOF", "IPTU", "IPVA", "INSS", "FGTS", "DARF", "SESC", "SENAC", "SENAI", "USP", "UNIP", "PUC", "FGV", "BTG",
  "XP", "BB", "CEF", "HSBC", "BMW", "VW", "KFC", "AWS", "HBO", "IBM", "LG", "HP", "GNV", "SUS", "OAB", "CREA", "CRM",
  "DETRAN", "ABC", "II", "III", "IV",
]);
const CONNECTORS = new Set(["de", "da", "do", "das", "dos", "e", "em", "na", "no", "nas", "nos", "a", "o", "as", "os", "com", "para", "por"]);
const VOWELS = /[AEIOUYÁÀÂÃÉÊÍÓÔÕÚÜ]/;

// Letras latinas, com acento. O projeto compila para ES5, sem \p{L}.
const LETTER = /[A-Za-zÀ-ÖØ-öø-ÿ]/;
const LOWERCASE = /[a-zß-öø-ÿ]/;

const capitalize = (word: string) =>
  word.toLowerCase().replace(/(^|[-'’/.*])([a-zß-öø-ÿ])/g, (_match, start: string, letter: string) => start + letter.toUpperCase());

function titleCase(words: string[]): string {
  return words
    .map((word, index) => {
      const letters = word.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
      if (ACRONYMS.has(word)) return word;
      if (index > 0 && CONNECTORS.has(word.toLowerCase())) return word.toLowerCase();
      if (/\d/.test(word)) return word;
      if (letters.length === 1 && word.length === 1) return word;
      if (letters.length > 0 && letters.length <= 4 && !VOWELS.test(letters)) return word;
      return capitalize(word);
    })
    .join(" ");
}

/**
 * "PAYPAL *LOJA X LOS ANGELES USA" vira "Loja X". Tira intermediador, cidade e país, marcador
 * de parcela e ajusta as maiúsculas. Texto já legível volta igual e, na dúvida, fica o original.
 */
export function merchantLabel(description: string): string {
  const original = (description ?? "").replace(/\s+/g, " ").trim();
  if (!original) return description ?? "";
  if (isUnnamedCardPurchase(original)) return UNNAMED_CARD_PURCHASE_LABEL;

  const withoutIntermediary = original.replace(INTERMEDIARY_PREFIX, "").trim();
  const withoutCnpj = withoutIntermediary.replace(LEADING_CNPJ, "");
  const stripped = LETTER.test(withoutCnpj) ? withoutCnpj : withoutIntermediary;
  const name = LETTER.test(stripped) ? stripped : original;

  if (LOWERCASE.test(name)) {
    // "Pix enviado para LOJA EXEMPLO": o prefixo do banco fica, o nome em maiúsculas é limpo.
    const prefixed = KNOWN_PREFIX.exec(name);
    if (prefixed && LETTER.test(prefixed[2]) && !LOWERCASE.test(prefixed[2])) return `${prefixed[1]} ${cleanRaw(prefixed[2])}`;
    // Escrito por alguém (tem minúsculas): fica como está.
    const merged = mergeAsterisk(name);
    return LETTER.test(merged) ? merged : name;
  }
  return cleanRaw(name);
}

// Prefixos que o banco escreve em minúsculas antes de um nome em maiúsculas.
const KNOWN_PREFIX = /^(Pix enviado para|Pix enviado a|Pix recebido de|Pagamento Boleto|Pagamento de boleto) (.+)$/i;

// Parcela no fim, inclusive colada no asterisco: "LOJA BRA 3/6", "SEGU*09 DE 10".
const TRAILING_INSTALLMENT = /[\s*\-–]*\(?\s*(?:PARC(?:ELA)?\.?\s*)?\d{1,2}\s*(?:[/\\]|\s+DE\s+)\s*\d{1,2}\s*\)?\s*$/i;
const withoutTrailingInstallment = (text: string) => {
  const stripped = text.replace(TRAILING_INSTALLMENT, "").trim();
  return LETTER.test(stripped) ? stripped : text;
};

/** Descrição toda em maiúsculas, como vem da bandeira. */
function cleanRaw(name: string): string {
  // Parcela, depois cidade e país, depois parcela de novo: o marcador pode vir antes ou depois do país.
  const withoutLocation = removeLocation(withoutTrailingInstallment(name).split(" ")).join(" ");
  // Os lados do asterisco são comparados sem a cidade: "MERCADOLIVRE*MERCADOLI OSASCO BRA".
  const merged = mergeAsterisk(withoutTrailingInstallment(withoutLocation));
  const words = stripInstallmentMarker(merged).replace(/[\s\-–*]+$/, "").split(" ");
  // "UBER UBER CASH": a primeira palavra repetida aparece uma vez.
  if (words.length > 2 && compact(words[0]).length > 1 && compact(words[0]) === compact(words[1])) words.shift();
  const label = words.join(" ");
  return titleCase((LETTER.test(label) ? label : name).split(" "));
}
