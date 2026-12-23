import { expect, it } from "vitest";
import { detailedBillCheck } from "./recurring-bills";
import type { SpendingEntry } from "./spending";

it("considera apenas compras do ciclo da recorrente após a troca", () => {
  const card = { name: "Cartão Lua", billingCycleDay: 7, dueDateDay: 11,
    cycleHistory: { base: { billingCycleDay: 16, dueDateDay: 23 },
      changes: [{ from: "2027-01", billingCycleDay: 7, dueDateDay: 11 }] } };
  const bill = { description: "Fatura Cartão Lua", origin: "Conta" };
  function detailed(date: Date) {
    const purchase = { transaction: { description: "Loja", origin: card.name, date }, amount: 10, isRefund: false, segment: "current" } as SpendingEntry;
    return detailedBillCheck([purchase], [card], new Date(2027, 0, 15))(bill);
  }
  expect(detailed(new Date(2026, 11, 16))).toBe(false);
  expect(detailed(new Date(2026, 11, 17))).toBe(true);
  expect(detailed(new Date(2027, 0, 7))).toBe(true);
  expect(detailed(new Date(2027, 0, 8))).toBe(false);
});
