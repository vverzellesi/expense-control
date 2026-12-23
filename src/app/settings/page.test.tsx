import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import SettingsPage from "./page";

vi.mock("@/components/SpaceFamiliaTab", () => ({ SpaceFamiliaTab: () => null }));

const base = { billingCycleDay: 16, dueDateDay: 23 };
const change = { from: "2026-07", billingCycleDay: 7, dueDateDay: 11 };
const history = { base, changes: [change, { ...base, from: "2027-03" }] };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function edit(withHistory = true, today = new Date(2026, 11, 15)) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(today);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const put = vi.fn();
  const card = {
    id: "card", name: "Cartão azul", type: "CREDIT_CARD", ...base,
    cycleHistory: withHistory ? history : undefined,
  };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") put(url, JSON.parse(String(init.body)));
    return Response.json(url === "/api/origins" ? [card] : []);
  });
  render(<SettingsPage />);
  fireEvent.mouseDown(await screen.findByRole("tab", { name: "Origens" }));
  fireEvent.click(screen.getByRole("button", { name: "Editar Cartão azul" }));
  return async () => {
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    return put.mock.calls[0][1];
  };
}

const month = () => screen.getByLabelText("A partir do vencimento");
const year = () => screen.getByLabelText("Ano do vencimento");
const closing = () => screen.getByLabelText("Dia fechamento");
const due = () => screen.getByLabelText("Dia vencimento");

it("usa o próximo vencimento na virada do ano e a regra vigente, mesmo com mudança futura", async () => {
  const save = await edit();
  expect(month()).toHaveValue("01");
  expect(year()).toHaveValue(2027);
  expect(closing()).toHaveValue(7);
  fireEvent.change(due(), { target: { value: "12" } });
  expect(await save()).toMatchObject({ cycleFrom: "2027-01", billingCycleDay: 7, dueDateDay: 12 });
});

it("permite alterar o mês de início em um cartão sem histórico", async () => {
  const save = await edit(false);
  expect(month()).toHaveValue("12");
  fireEvent.change(closing(), { target: { value: "7" } });
  fireEvent.change(due(), { target: { value: "11" } });
  fireEvent.change(month(), { target: { value: "02" } });
  fireEvent.change(year(), { target: { value: "2027" } });
  expect(await save()).toMatchObject({ cycleFrom: "2027-02", billingCycleDay: 7, dueDateDay: 11 });
});

it("abre e edita uma vigência anterior", async () => {
  const save = await edit(true, new Date(2027, 4, 1));
  fireEvent.click(screen.getByRole("button", { name: "Editar vigência de 07/2026" }));
  expect(month()).toHaveValue("07");
  expect(year()).toHaveValue(2026);
  expect(due()).toHaveValue(11);
  fireEvent.change(closing(), { target: { value: "5" } });
  expect(await save()).toMatchObject({ cycleFrom: "2026-07", billingCycleDay: 5, dueDateDay: 11 });
});

it("avisa que a correção apaga as mudanças e pode alterar meses passados", async () => {
  const save = await edit();
  fireEvent.click(screen.getByRole("switch", { name: "Corrigir todo o histórico" }));
  expect(screen.getByText(/apaga as mudanças.*meses passados/i)).toBeVisible();
  const body = await save();
  expect(body).toMatchObject({ correctCycle: true, billingCycleDay: 7, dueDateDay: 11 });
  expect(body).not.toHaveProperty("cycleFrom");
});

it("renomeia sem sobrescrever o ciclo futuro", async () => {
  const save = await edit();
  fireEvent.change(screen.getByDisplayValue("Cartão azul"), { target: { value: "Cartão verde" } });
  const body = await save();
  expect(body.name).toBe("Cartão verde");
  for (const key of ["cycleFrom", "correctCycle", "billingCycleDay", "dueDateDay"]) {
    expect(body).not.toHaveProperty(key);
  }
});

it("ao trocar o mês, mantém o dia editado e busca o outro na regra do período escolhido", async () => {
  const save = await edit();
  fireEvent.change(closing(), { target: { value: "5" } });
  fireEvent.change(month(), { target: { value: "05" } });
  fireEvent.change(year(), { target: { value: "2026" } });
  expect(due()).toHaveValue(23);
  expect(await save()).toMatchObject({ cycleFrom: "2026-05", billingCycleDay: 5, dueDateDay: 23 });
});
