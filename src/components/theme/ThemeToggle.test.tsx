import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ current: "/dashboard" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

import { ThemeSync, ThemeToggle } from "./ThemeToggle";
import { supportsDarkTheme, THEME_STORAGE_KEY, themeInitScript } from "./theme";

const root = document.documentElement;

describe("tema", () => {
  beforeEach(() => {
    localStorage.clear();
    root.classList.remove("dark");
    pathname.current = "/dashboard";
    window.history.replaceState(null, "", "/dashboard");
  });

  it("começa claro e salva a escolha no navegador", () => {
    render(<><ThemeSync /><ThemeToggle /></>);
    const toggle = screen.getByRole("switch", { name: "Tema escuro" });
    expect(toggle).not.toBeChecked();
    expect(root).not.toHaveClass("dark");

    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(root).toHaveClass("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    fireEvent.click(toggle);
    expect(root).not.toHaveClass("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("acompanha a troca feita em outra aba", () => {
    render(<ThemeSync />);
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY }));
    });
    expect(root).toHaveClass("dark");
  });

  it("mantém página pública e autenticação claras", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    const { rerender } = render(<ThemeSync />);
    expect(root).toHaveClass("dark");

    pathname.current = "/auth/login";
    rerender(<ThemeSync />);
    expect(root).not.toHaveClass("dark");

    expect(supportsDarkTheme("/")).toBe(false);
    expect(supportsDarkTheme("/reports")).toBe(true);
  });

  it.each(["/", "/auth/login", "/dashboard", "/transactions"])(
    "o script inicial segue a mesma regra em %s",
    (path) => {
      localStorage.setItem(THEME_STORAGE_KEY, "dark");
      window.history.replaceState(null, "", path);
      new Function(themeInitScript)();
      expect(root.classList.contains("dark")).toBe(supportsDarkTheme(path));
    }
  );
});
