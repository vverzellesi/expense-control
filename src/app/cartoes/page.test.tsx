import { expect, it, vi } from "vitest";

const redirect = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ redirect }));

import CartoesPage from "./page";

it("leva a antiga tela de Cartões para Faturas", () => {
  CartoesPage();
  expect(redirect).toHaveBeenCalledWith("/bills");
});
