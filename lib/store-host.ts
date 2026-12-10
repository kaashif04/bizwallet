// Store web addresses: <slug>.<NEXT_PUBLIC_STORE_DOMAIN> (a1bistro.bizeazy.my) opens that restaurant's page.
// The slug is the owner's choice in the BizEazy POS dashboard; guest_outlet_by_slug turns it into the outlet.
const DOMAIN = process.env.NEXT_PUBLIC_STORE_DOMAIN?.toLowerCase() || null;
const RESERVED = new Set(["www", "app", "api", "admin", "pos", "wallet", "hub", "mail"]);

const bare = (host: string | null | undefined) => host?.split(":")[0].toLowerCase() ?? "";

// undefined: not a subdomain of ours. null: one, but not a usable store name (reserved or malformed) -> not found.
export function storeSlug(host: string | null): string | null | undefined {
  const h = bare(host);
  if (!DOMAIN || !h.endsWith("." + DOMAIN)) return undefined;
  const slug = h.slice(0, -DOMAIN.length - 1);
  return /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(slug) && !RESERVED.has(slug) ? slug : null;
}

// One sign-in across every store address (and the bare domain).
export function cookieDomain(host: string | null | undefined): string | undefined {
  const h = bare(host);
  return DOMAIN && (h === DOMAIN || h.endsWith("." + DOMAIN)) ? "." + DOMAIN : undefined;
}
