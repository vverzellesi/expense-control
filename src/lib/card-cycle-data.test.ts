import { expect, it, vi } from "vitest";
import type { SpendingContext } from "./spending-data";
import { personalCycleKey, withCycles } from "./card-cycle-data";

const db = vi.hoisted(() => ({
  space: { findUniqueOrThrow: vi.fn() },
  settings: { findMany: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ default: db }));

it("usa a chave pessoal do vínculo quando o contexto não informa espaço", async () => {
  const ctx: SpendingContext = { userId: "u", ownerFilter: { userId: "u" } };
  const history = {
    base: { billingCycleDay: 16, dueDateDay: 23 },
    changes: [{ from: "2026-07", billingCycleDay: 7, dueDateDay: 11 }],
  };
  expect(personalCycleKey("a")).toBe("card-cycle:personal:a");
  db.settings.findMany.mockResolvedValue([{ key: personalCycleKey("a"), value: JSON.stringify(history) }]);
  expect(await withCycles(ctx, [{ id: "a" }])).toEqual([{ id: "a", cycleHistory: history }]);
  expect(db.settings.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { userId: "u", key: { in: [personalCycleKey("a")] } },
  }));
});

it("respeita o espaço do filtro quando spaceId está ausente", async () => {
  const ctx: SpendingContext = { userId: "u", ownerFilter: { spaceId: "s" } };
  db.space.findUniqueOrThrow.mockResolvedValue({ createdBy: "criador" });
  db.settings.findMany.mockResolvedValue([]);
  await withCycles(ctx, [{ id: "a" }]);
  expect(db.settings.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { userId: "criador", key: { in: ["card-cycle:space:s:a"] } },
  }));
});
