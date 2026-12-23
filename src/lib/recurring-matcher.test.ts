import { describe, it, expect } from "vitest";
import { matchRecurring, type RecurringCandidate } from "./recurring-matcher";

const recurring = (description: string, overrides: Partial<RecurringCandidate> = {}): RecurringCandidate => ({
  id: description,
  description,
  origin: "Conta Exemplo",
  categoryId: null,
  ...overrides,
});

const match = (
  description: string,
  recurrings: RecurringCandidate[],
  options: { origin?: string; categoryId?: string | null; linked?: string[] } = {}
) => {
  const result = matchRecurring(
    { description, origin: options.origin ?? "Conta Exemplo", categoryId: options.categoryId },
    recurrings,
    (candidate) => (options.linked ?? []).includes(candidate.id)
  );
  return { id: result.recurring?.id ?? null, reason: result.reason };
};

describe("matchRecurring", () => {
  it("palavras genéricas não vinculam pessoas diferentes", () => {
    const beltrano = recurring("Pix enviado para BELTRANO");
    expect(match("Pix enviado para FULANO", [beltrano])).toEqual({ id: null, reason: "no_match" });
  });

  it("escolhe a pessoa certa quando as recorrentes só diferem no nome", () => {
    const all = [recurring("Pix enviado para FULANO"), recurring("Pix enviado para BELTRANO")];
    expect(match("PIX ENVIADO PARA FULANO", all)).toEqual({ id: "Pix enviado para FULANO", reason: null });
  });

  it("recorrente feita só de palavras genéricas não vincula sozinha", () => {
    expect(match("Débito automático conta de luz", [recurring("Pagamento débito automático")]).reason).toBe("no_match");
  });

  it("a palavra que só uma recorrente tem vence a que todas têm", () => {
    const all = [recurring("Academia"), recurring("Academia XYZ")];
    expect(match("ACADEMIA XYZ CENTRO", all)).toEqual({ id: "Academia XYZ", reason: null });
  });

  it("sobrenome em comum não atrapalha o nome", () => {
    const all = [recurring("Pix FULANO EXEMPLAR"), recurring("Pix BELTRANO EXEMPLAR")];
    expect(match("PIX FULANO EXEMPLAR", all).id).toBe("Pix FULANO EXEMPLAR");
  });

  it("entre palavras igualmente raras, vence a mais longa", () => {
    const all = [recurring("Clube Sol"), recurring("Streaming Exemplo")];
    expect(match("SOL STREAMING", all).id).toBe("Streaming Exemplo");
  });

  it("empate não vincula", () => {
    const all = [recurring("Academia Norte"), recurring("Academia Sul")];
    expect(match("ACADEMIA CENTRO", all)).toEqual({ id: null, reason: "ambiguous" });
  });

  it("empate continua sem vínculo quando uma das recorrentes já foi vinculada no mês", () => {
    const all = [recurring("Academia Norte"), recurring("Academia Sul")];
    expect(match("ACADEMIA CENTRO", all, { linked: ["Academia Norte"] }).reason).toBe("ambiguous");
  });

  it("vencedora já vinculada no mês não passa a vaga para outra recorrente", () => {
    const all = [recurring("Pix FULANO EXEMPLAR"), recurring("Pix BELTRANO EXEMPLAR")];
    expect(match("PIX FULANO EXEMPLAR", all, { linked: ["Pix FULANO EXEMPLAR"] })).toEqual({ id: null, reason: "already_linked" });
  });

  it("informa origem e categoria divergentes", () => {
    expect(match("STREAMING", [recurring("Streaming")], { origin: "Outra Conta" }).reason).toBe("different_origin");
    expect(match("STREAMING", [recurring("Streaming", { categoryId: "a" })], { categoryId: "b" }).reason).toBe("different_category");
  });

  it("sem colisão, continua casando por parte da palavra, sem acento e sem caixa", () => {
    expect(match("EBN*STREAMINGEXEMPLO", [recurring("Streaming")]).id).toBe("Streaming");
    expect(match("COLEGIO CENTRAL", [recurring("Colégio")]).id).toBe("Colégio");
  });

  it("ignora pontuação colada na palavra", () => {
    expect(match("STREAMING MENSAL", [recurring("Streaming+ (família)")]).id).toBe("Streaming+ (família)");
  });
});
