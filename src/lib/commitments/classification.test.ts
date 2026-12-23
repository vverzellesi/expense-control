import { describe, expect, it } from "vitest";
import { RECURRING_PATTERNS } from "@/lib/categorizer";
import { classifyRecurring, isConsumptionBill, isServiceClassified } from "./classification";

describe("classifyRecurring", () => {
  it.each([
    ["Netflix Premium", "Netflix"],
    ["PAYPAL *SPOTIFY", "Spotify"],
    ["AMAZONPRIMEBR", "Amazon Prime"],
    ["APPLE.COM/BILL", "Apple"],
    ["Disney+ Combo", "Disney+"],
    ["Star+", "Star+"],
    ["Canva Pro", "Canva"],
    ["iFood Clube", "iFood"],
  ])("%s é assinatura", (description, service) => {
    expect(classifyRecurring(description)).toMatchObject({ kind: "subscription", reason: "KNOWN_SERVICE", service });
  });

  it("reconhece o serviço mesmo quando outro padrão casa no meio de uma palavra", () => {
    // "ULTIMATE" contém "TIM".
    expect(classifyRecurring("Xbox Game Pass Ultimate")).toMatchObject({ kind: "subscription", service: "Xbox" });
  });

  it("vale a palavra assinatura escrita na descrição", () => {
    expect(classifyRecurring("Assinatura Revista Exemplo")).toMatchObject({ kind: "subscription", reason: "DECLARED", service: null });
  });

  it.each(["Aluguel", "Condomínio", "Energia Elétrica", "Água e Esgoto", "Internet Exemplo", "Assinatura Internet Exemplo"])(
    "%s é conta fixa",
    (description) => expect(classifyRecurring(description)).toMatchObject({ kind: "fixed", reason: "FIXED_BILL" })
  );

  it.each(["Claro Móvel", "TIM", "Sem Parar", "Nubank Vida", "Claro TV + Netflix"])(
    "%s é conta fixa por ser telefonia, pedágio ou seguro",
    (description) => expect(classifyRecurring(description)).toMatchObject({ kind: "fixed", reason: "NON_SUBSCRIPTION_SERVICE" })
  );

  it.each(["Starbucks", "Academia Star", "Calma Terapias", "Canvas Molduras", "iFood", "iFood Benefícios"])(
    "%s tem nome ambíguo e fica como fixa",
    (description) => expect(classifyRecurring(description)).toMatchObject({ kind: "fixed", reason: "AMBIGUOUS_NAME" })
  );

  it("serviço desconhecido fica como fixa, com o motivo", () => {
    const result = classifyRecurring("Clube Exemplo");
    expect(result).toMatchObject({ kind: "fixed", reason: "UNKNOWN_SERVICE", service: null });
    expect(result.message).toMatch(/não/i);
  });

  it("todo padrão do categorizador tem classificação definida", () => {
    expect(RECURRING_PATTERNS.map(({ name }) => name).filter((name) => !isServiceClassified(name))).toEqual([]);
  });
});

describe("isConsumptionBill", () => {
  it("reconhece contas que variam com o uso", () => {
    for (const name of ["Conta de Luz", "Água", "Gás encanado", "Energia Elétrica", "Sem Parar"]) {
      expect(isConsumptionBill(name)).toBe(true);
    }
    expect(isConsumptionBill("Conta da casa", "Energia")).toBe(true);
  });

  it("não confunde com contas de valor fixo", () => {
    for (const name of ["Aluguel", "Netflix", "Magazine Exemplo", "Aguardente Clube"]) expect(isConsumptionBill(name)).toBe(false);
  });
});
