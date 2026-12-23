export const THEME_STORAGE_KEY = "mypocket-theme";

export type Theme = "light" | "dark";

/** Página pública e autenticação têm cores próprias e ficam sempre claras. */
export function supportsDarkTheme(pathname: string): boolean {
  return pathname !== "/" && !pathname.startsWith("/auth");
}

/**
 * Roda no <head>, antes da primeira pintura, para a tela não piscar.
 * Precisa repetir a regra de supportsDarkTheme porque é executado como texto.
 */
export const themeInitScript = `(function(){try{var p=location.pathname;if(localStorage.getItem("${THEME_STORAGE_KEY}")==="dark"&&p!=="/"&&p.indexOf("/auth")!==0){document.documentElement.classList.add("dark")}}catch(e){}})()`;
