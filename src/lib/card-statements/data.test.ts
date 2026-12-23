import { describe, expect, it, vi } from "vitest";
import { readBank } from "./data";
import type { AuthContext } from "@/lib/auth-utils";

const links = vi.hoisted(() => vi.fn());
const sync = new Date("2025-05-20T12:00:00Z");
vi.mock("@/lib/db", () => ({ default: {
  pluggyAccountLink: { findMany: () => [{ id: "a", originId: "card", accountType: "CREDIT", lastSuccessfulSyncAt: sync }] },
  pluggySyncRun: { findMany: () => [] },
  pluggyTransactionLink: { findMany: links },
} }));

describe("evidência do emissor", () => {
  it("preserva somente a linha bancária excluída do consumo mesmo com cópia local apagada", async () => {
    const line = {
      accountLinkId: "a", direction: "CREDIT", billId: "cycle", sourceStatus: "POSTED", lastSeenAt: sync,
      sourceAmountCents: 1200, sourceDate: sync, ledgerDate: sync, currencyCode: "BRL", creditKind: "bill_payment",
      sourceDescription: "Crédito do banco", disposition: "excluded", transactionId: "deleted",
      transaction: { userId: "u", spaceId: null, deletedAt: sync, origin: "Cartão", description: "Cópia" },
    };
    links.mockResolvedValue([line, { ...line, disposition: "created" },
      { ...line, transaction: { ...line.transaction, userId: "other" } },
      { ...line, transaction: { ...line.transaction, spaceId: "space" } }]);
    const data = await readBank({ userId: "u", spaceId: null, ownerFilter: { userId: "u" } } as AuthContext,
      [{ id: "card", name: "Cartão", billingCycleDay: null, dueDateDay: null }]);
    expect(data?.lines).toEqual([expect.objectContaining({
      id: null, description: "Crédito do banco", kind: "payment", cents: 1200, confirmed: true,
    })]);
  });
});
