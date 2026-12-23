import { describe, expect, it } from "vitest";
import { signedAmount } from "./transaction-amount";

describe("signedAmount", () => {
  it.each([
    [{ type: "EXPENSE", amount: 10 }, undefined, -10],
    [{ type: "INCOME", amount: -10 }, undefined, 10],
    [{ type: "TRANSFER", amount: 10 }, undefined, -10],
    [{ type: "TRANSFER", amount: 10, transferDirection: "IN" }, undefined, 10],
    [{ type: "TRANSFER", amount: 10, transferDirection: "OUT" }, 10, -10],
    [{ type: "TRANSFER", amount: 10, transferDirection: "IN" }, -10, 10],
    [{ type: "TRANSFER", amount: 10 }, -10, -10],
    [{ type: "TRANSFER", amount: 10 }, 10, 10],
    [{ type: "TRANSFER", amount: -10 }, 10, -10],
  ])("%o com valor gravado %s vira %d", (input, saved, expected) => {
    expect(signedAmount(input, saved)).toBe(expected);
  });
});
