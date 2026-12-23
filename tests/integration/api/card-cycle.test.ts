import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth-utils";
import { GET, PUT, DELETE } from "@/app/api/origins/route";
import { POST as migrate } from "@/app/api/spaces/[spaceId]/migrate/route";
import { DELETE as deleteSpace } from "@/app/api/spaces/[spaceId]/route";
import * as settings from "@/app/api/settings/route";

const db = vi.hoisted(() => ({
  category: { findMany: vi.fn(async () => []) },
  categoryRule: { findMany: vi.fn(async () => []) },
  spaceMember: { update: vi.fn() },
  origin: { createManyAndReturn: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), delete: vi.fn() },
  transaction: { findMany: vi.fn(async () => []), deleteMany: vi.fn(), updateMany: vi.fn() },
  recurringExpense: { updateMany: vi.fn() },
  installment: { updateMany: vi.fn() },
  billPayment: { updateMany: vi.fn() },
  space: { delete: vi.fn(), findUniqueOrThrow: vi.fn() },
  settings: { createMany: vi.fn(), findMany: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn(), findUnique: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ default: db }));

vi.mock("@/lib/space-context", async (load) => ({
  ...await load<typeof import("@/lib/space-context")>(),
  validateSpaceAccess: vi.fn(async () => ({ role: "ADMIN", hasMigrated: false })),
  setActiveSpaceId: vi.fn(),
}));

const base = { billingCycleDay: 16, dueDateDay: 23 };
const card = { id: "a", name: "Cartão", type: "CREDIT_CARD", ...base };
const next = { billingCycleDay: 7, dueDateDay: 11 };
const history = { base, changes: [{ ...next, from: "2026-07" }] };
const personal = { userId: "u", spaceId: null, permissions: null, ownerFilter: { userId: "u" } };
const request = (body = {}, path = "origins?id=a") =>
  new NextRequest("http://localhost/api/" + path, { method: "PUT", body: JSON.stringify(body) });
const update = (body: object) => PUT(request({ name: card.name, ...body }));

beforeEach(() => {
  vi.mocked(getAuthContext).mockResolvedValue(personal);
  db.$transaction.mockImplementation((fn) => fn(db));
  db.origin.findUnique.mockResolvedValue(card);
  db.origin.findMany.mockResolvedValue([card]);
  db.origin.update.mockImplementation(({ data }) => ({ ...card, ...data }));
  db.settings.findMany.mockResolvedValue([]);
  db.space.findUniqueOrThrow.mockResolvedValue({ createdBy: "criador" });
});

describe("vigência da origem", () => {
  it.each([{}, { cycleFrom: "2026-13" }, { cycleFrom: "2026-07", correctCycle: true }])(
    "rejeita alteração sem vigência inequívoca %j", async (fields) => {
      expect((await update({ ...next, ...fields })).status).toBe(400);
      expect(db.origin.update).not.toHaveBeenCalled();
    },
  );

  it("salva a regra anterior e devolve o histórico pelo ID mesmo após renomear", async () => {
    const response = await update({ ...next, cycleFrom: "2026-07", name: "Novo" });
    expect(await response.json()).toMatchObject({ ...next, cycleHistory: history });
    const { create } = db.settings.upsert.mock.calls[0][0];
    expect(create.userId).toBe("u");
    expect(JSON.parse(create.value)).toEqual(history);
    db.settings.findMany.mockResolvedValue([create]);
    db.origin.findMany.mockResolvedValue([{ ...card, ...next, name: "Novo" }]);
    expect(await (await GET()).json()).toEqual([{ ...card, ...next, name: "Novo", cycleHistory: history }]);
    expect(db.origin.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "u", spaceId: null } }));
    for (const model of [db.transaction, db.installment, db.recurringExpense]) {
      expect(model.updateMany).toHaveBeenCalledWith({
        where: { userId: "u", spaceId: null, origin: card.name }, data: { origin: "Novo" },
      });
    }
    expect(db.billPayment.updateMany).toHaveBeenCalledWith({
      where: { userId: "u", origin: card.name }, data: { origin: "Novo" },
    });
  });

  it("edita um mês anterior, preservando o vencimento da época e a mudança futura", async () => {
    const future = { ...base, from: "2027-01" };
    db.settings.findMany.mockResolvedValue([{
      key: "card-cycle:personal:a", value: JSON.stringify({ base, changes: [...history.changes, future] }),
    }]);
    const response = await update({ cycleFrom: "2026-07", billingCycleDay: 5 });
    expect(await response.json()).toMatchObject({
      ...base, cycleHistory: { base, changes: [{ from: "2026-07", billingCycleDay: 5, dueDateDay: 11 }, future] },
    });
  });

  it("renomeia sem substituir uma vigência programada", async () => {
    db.settings.findMany.mockResolvedValue([{ key: "card-cycle:personal:a", value: JSON.stringify(history) }]);
    const response = await update({ name: "Novo" });
    expect(await response.json()).toMatchObject({ name: "Novo", cycleHistory: history });
    expect(db.settings.upsert).not.toHaveBeenCalled();
    expect(db.settings.deleteMany).not.toHaveBeenCalled();
  });

  it("não cria vigência ao reenviar os dias atuais", async () => {
    expect((await update(base)).status).toBe(200);
    expect(db.settings.upsert).not.toHaveBeenCalled();
    expect(db.settings.deleteMany).not.toHaveBeenCalled();
  });

  it("permite corrigir todo o período sem mudar os dias atuais e limpa ao excluir", async () => {
    expect((await update({ ...base, correctCycle: true })).status).toBe(200);
    expect(db.settings.deleteMany).toHaveBeenCalledTimes(1);
    expect((await DELETE(request())).status).toBe(200);
    expect(db.settings.deleteMany).toHaveBeenCalledTimes(2);
  });

  it("compartilha a regra sem alterar pagamentos pessoais", async () => {
    vi.mocked(getAuthContext).mockResolvedValue({ ...personal, spaceId: "s", ownerFilter: { spaceId: "s" } });
    expect((await update({ ...next, cycleFrom: "2026-07", name: "Novo" })).status).toBe(200);
    const { create } = db.settings.upsert.mock.calls[0][0];
    expect(create.userId).toBe("criador");
    expect(db.billPayment.updateMany).not.toHaveBeenCalled();
    vi.mocked(getAuthContext).mockResolvedValue({ ...personal, userId: "outro", spaceId: "s", ownerFilter: { spaceId: "s" } });
    db.settings.findMany.mockResolvedValue([create]);
    expect((await (await GET()).json())[0].cycleHistory).toEqual(history);
    expect(db.settings.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { userId: "criador", key: { in: [create.key] } },
    }));
  });

  it("protege o histórico na API genérica de configurações", async () => {
    await update({ ...next, cycleFrom: "2026-07" });
    const { key } = db.settings.upsert.mock.calls[0][0].create;
    vi.clearAllMocks();
    const req = request({ key, value: "inválido" }, "settings?key=" + encodeURIComponent(key));
    expect((await settings.GET(req)).status).toBe(403);
    expect((await settings.POST(req)).status).toBe(403);
    expect((await settings.DELETE(req)).status).toBe(403);
    expect(db.settings.upsert).not.toHaveBeenCalled();
    expect(db.settings.deleteMany).not.toHaveBeenCalled();
    await settings.GET(request({}, "settings"));
    expect(db.settings.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "u", NOT: { key: { startsWith: "card-cycle:" } } },
    }));
  });
});

describe("ciclos do espaço", () => {
  const params = Promise.resolve({ spaceId: "s" });

  it("migra apenas origens ausentes e vincula o histórico ao novo ID mesmo fora de ordem", async () => {
    db.origin.findMany.mockResolvedValueOnce([card, { id: "b", name: "Outro" }, { id: "c", name: "Existente" }])
      .mockResolvedValueOnce([{ name: "Existente" }]);
    db.settings.findMany.mockResolvedValue([{ key: "card-cycle:personal:a", value: JSON.stringify(history) }]);
    db.origin.createManyAndReturn.mockResolvedValue([{ id: "y", name: "Outro" }, { id: "x", name: card.name }]);
    const response = await migrate(request(), { params });
    expect(await response.json()).toMatchObject({ newOrigins: 2 });
    expect(db.settings.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "test-user-id", key: { in: ["card-cycle:personal:a", "card-cycle:personal:b"] } },
    }));
    const { data } = db.settings.createMany.mock.calls[0][0];
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({ key: "card-cycle:space:s:x", userId: "criador" });
    expect(JSON.parse(data[0].value)).toEqual(history);
  });

  it("exclui apenas o histórico do espaço removido", async () => {
    db.space.delete.mockResolvedValue({ createdBy: "criador" });
    expect((await deleteSpace(request(), { params })).status).toBe(200);
    expect(db.settings.deleteMany).toHaveBeenCalledWith({
      where: { userId: "criador", key: { startsWith: "card-cycle:space:s:" } },
    });
  });
});
