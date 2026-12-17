import { setBaseUrl } from "@workspace/api-client-react";

/**
 * Builds an API URL pointing either to the configured Russian backend
 * (e.g. https://api.altamo.store via VITE_API_BASE_URL) or to the local
 * same-origin /api proxy during development.
 */
const configuredApiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)
  ?.trim()
  .replace(/\/+$/, "") || "";

if (configuredApiBase) {
  setBaseUrl(configuredApiBase);
}

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return configuredApiBase ? `${configuredApiBase}${normalizedPath}` : normalizedPath;
}

export function apiCredentials(): RequestCredentials {
  return configuredApiBase ? "include" : "same-origin";
}

export function isRemoteApiConfigured(): boolean {
  return configuredApiBase.length > 0;
}
