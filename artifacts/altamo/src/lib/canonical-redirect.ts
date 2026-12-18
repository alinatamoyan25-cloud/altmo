/**
 * Dormant canonical domain redirect from technical Replit production domains
 * (*.replit.app) to the primary storefront domain (e.g. altamo.store).
 *
 * Inactive by default: activates ONLY when VITE_CANONICAL_HOST is explicitly set
 * (for example, VITE_CANONICAL_HOST=altamo.store). Never triggers in local dev
 * or Replit preview (*.replit.dev / localhost).
 */
const canonicalHost = (import.meta.env.VITE_CANONICAL_HOST as string | undefined)
  ?.trim()
  .toLowerCase() || "";

export function enforceCanonicalDomain(): void {
  if (!canonicalHost || typeof window === "undefined") return;
  const currentHost = window.location.hostname.toLowerCase();
  if (currentHost === canonicalHost || currentHost === `www.${canonicalHost}`) return;
  if (!currentHost.endsWith(".replit.app")) return;

  const target = `https://${canonicalHost}${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.location.replace(target);
}
