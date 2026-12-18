// Store web addresses: <slug>.<NEXT_PUBLIC_STORE_DOMAIN> (a1bistro.bizeazy.my) opens that restaurant's page.
// The slug is the owner's choice in the BizEazy POS dashboard; guest_outlet_by_slug turns it into the outlet.
const DOMAIN = process.env.NEXT_PUBLIC_STORE_DOMAIN?.toLowerCase() || null;
const RESERVED = new Set(["www", "app", "api", "admin", "pos", "wallet", "hub", "mail"]);
// Until a domain is bought: wallet.vercel.app/a1bistro. Names that are already pages here can't be store names.
const PAGES = new Set(["auth", "booking", "customer", "invite", "k", "kiosk", "login", "order", "r", "refund", "refund-policy", "s", "scan", "manifest", "avatars", "cards", "games", "mascot", "tiles"]);
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

export function pathSlug(path: string): string | null {
  const s = path.slice(1).toLowerCase();
  return SLUG.test(s) && !RESERVED.has(s) && !PAGES.has(s) ? s : null;
}

const bare = (host: string | null | undefined) => host?.split(":")[0].toLowerCase() ?? "";

// undefined: not a subdomain of ours. null: one, but not a usable store name (reserved or malformed) -> not found.
export function storeSlug(host: string | null): string | null | undefined {
  const h = bare(host);
  if (!DOMAIN || !h.endsWith("." + DOMAIN)) return undefined;
  const slug = h.slice(0, -DOMAIN.length - 1);
  return SLUG.test(slug) && !RESERVED.has(slug) ? slug : null;
}

// One sign-in across every store address (and the bare domain).
export function cookieDomain(host: string | null | undefined): string | undefined {
  const h = bare(host);
  return DOMAIN && (h === DOMAIN || h.endsWith("." + DOMAIN)) ? "." + DOMAIN : undefined;
}
