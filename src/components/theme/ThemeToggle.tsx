"use client";

import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Moon } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { supportsDarkTheme, THEME_STORAGE_KEY, type Theme } from "./theme";

const listeners = new Set<() => void>();
// Vale para a sessão quando o navegador bloqueia o localStorage.
let fallbackTheme: Theme = "light";

function readTheme(): Theme {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return fallbackTheme;
  }
}

function setTheme(theme: Theme) {
  fallbackTheme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Sem armazenamento disponível: a escolha vale até recarregar.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === THEME_STORAGE_KEY || event.key === null) listener();
  }
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function useTheme(): Theme {
  return useSyncExternalStore(subscribe, readTheme, () => "light");
}

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Mantém a classe do tema correta na troca de tema e na navegação interna. */
export function ThemeSync() {
  const theme = useTheme();
  const pathname = usePathname();

  useIsomorphicLayoutEffect(() => {
    // readTheme evita remover a classe durante a hidratação, quando
    // useSyncExternalStore ainda devolve o valor do servidor.
    document.documentElement.classList.toggle(
      "dark",
      readTheme() === "dark" && supportsDarkTheme(pathname)
    );
  }, [theme, pathname]);

  return null;
}

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useTheme();

  return (
    <label
      className={cn(
        "flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
        className
      )}
    >
      <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1">Tema escuro</span>
      <Switch
        checked={theme === "dark"}
        onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
        aria-label="Tema escuro"
      />
    </label>
  );
}
