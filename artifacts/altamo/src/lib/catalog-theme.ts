declare global {
  interface Window {
    altamoCatalogTheme?: {
      setActive(active: boolean): void;
    };
  }
}

export function setCatalogThemeActive(active: boolean) {
  if (!window.altamoCatalogTheme) {
    console.error("ALTAMO scheduled catalog theme script did not initialize.");
    return;
  }

  window.altamoCatalogTheme.setActive(active);
}
