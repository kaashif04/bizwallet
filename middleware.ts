import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { PLACE_COOKIE, placeHome } from "@/lib/place";
import { lastPlaceId } from "@/lib/places";
import { cookieDomain, pathSlug, storeSlug } from "@/lib/store-host";

// Store address -> outlet, kept a minute per server instance so the home page
// doesn't pay a lookup every visit. ponytail: per-instance cache; a renamed address shows within a minute.
const slugs = new Map<string, { id: string | null; at: number }>();
const OLD_HOSTS = new Set(["bizeazy-wallet.yabarr.com", "bizeazy-wallet.vercel.app"]);

// Route protection + session refresh.
//
//  - Signed out on /customer/*                       -> /login
//  - Signed out on /                                 -> the last restaurant's page, else /login
//  - Signed-in member on / or /login                 -> ?redirect, else the last restaurant's page, else the scanner
//  - Signed in without a member row (BizEazy POS staff)   -> /login?account=staff
//
// BizEazy Order is customer-only; managers use the BizEazy POS dashboard.
export async function middleware(request: NextRequest) {
  // Old addresses (printed table QRs, links already shared) move to the main one, same path and query.
  // Pages only: /api stays put, because Billplz and Lalamove call back to the address they were given.
  const main = process.env.MAIN_HOST;
  const at = request.headers.get("host")?.split(":")[0].toLowerCase();
  if (main && at && at !== main && OLD_HOSTS.has(at) && !request.nextUrl.pathname.startsWith("/api/") && (request.method === "GET" || request.method === "HEAD")) {
    const to = request.nextUrl.clone();
    to.host = main;
    to.port = "";
    to.protocol = "https:";
    return NextResponse.redirect(to, 308);
  }

  // Start with a passthrough response we can attach refreshed cookies to.
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options: CookieOptions }[]
        ) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
      cookieOptions: { domain: cookieDomain(request.headers.get("host")) },
    }
  );

  // IMPORTANT: getUser() revalidates the token with Supabase (don't trust
  // getSession() in middleware) and refreshes cookies via setAll above.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;

  // a1bistro.bizeazy.my: the restaurant's own page, signed in or not, at its own address.
  const host = request.headers.get("host");
  const sub = path === "/" ? storeSlug(host) : undefined; // undefined: not a store address
  // /a1bistro/order and /a1bistro/delivery: that restaurant's pickup menu, query string kept (?src=wa, ?item=);
  // /a1bistro/preorder: its pre-order offer.
  const [, first, action, extra] = path.split("/");
  const order = extra === undefined && (action === "order" || action === "delivery" || action === "preorder") ? action : null;
  const slug = sub !== undefined ? sub : pathSlug(order ? `/${first}` : path); // no store domain yet: /a1bistro does the same
  if (sub !== undefined || slug) {
    let hit = slug ? slugs.get(slug) : undefined;
    if (slug && (!hit || Date.now() - hit.at > 60_000)) {
      const { data } = await supabase.rpc("guest_outlet_by_slug", { p_slug: slug });
      hit = { id: typeof data === "string" ? data : null, at: Date.now() };
      slugs.set(slug, hit);
    }
    // A store address with an unknown, closed or reserved name gets the 404 page; an unknown /name just carries on,
    // and an unknown /name/order gets the 404 too.
    if (hit?.id || sub !== undefined || order) {
      const q = new URLSearchParams(request.nextUrl.search);
      if (order === "preorder" && !q.has("preorder")) q.set("preorder", "");
      const qs = q.toString();
      const to = !hit?.id ? "/store-not-found" : order ? `/order/p/${hit.id}${qs ? `?${qs}` : ""}` : `/s/${hit.id}`;
      const res = NextResponse.rewrite(new URL(to, request.url), { request });
      response.cookies.getAll().forEach((c) => res.cookies.set(c));
      if (hit?.id) res.cookies.set(PLACE_COOKIE, hit.id, { path: "/", maxAge: 31536000, sameSite: "lax" });
      return res;
    }
  }

  const home = placeHome(request.cookies.get(PLACE_COOKIE)?.value);
  // Ordering (table QR and pickup) works signed out: guests pay with a phone number.
  const isCustomerArea = path.startsWith("/customer");

  // A redirect is a new response: carry over any cookies getUser() just
  // refreshed, or the browser keeps a spent refresh token and gets signed out.
  const redirectTo = (to: string) => {
    const res = NextResponse.redirect(new URL(to, request.url));
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  // Not signed in -> bounce to login (remembering where they wanted to go).
  if (!user) {
    if (isCustomerArea) return redirectTo(`/login?redirect=${encodeURIComponent(path)}`);
    if (path === "/") return redirectTo(home.startsWith("/s/") ? home : "/login");
    return response;
  }

  // Signed in: skip the login screen. One login serves every Biz app, so a
  // BizEazy POS staff account (no member row) gets an explanation instead.
  if (isCustomerArea || path === "/" || path === "/login") {
    const { data: member } = await supabase
      .from("members")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();
    if (!member) {
      return path === "/login" ? response : redirectTo("/login?account=staff");
    }
    if (path === "/" || path === "/login") {
      const next = request.nextUrl.searchParams.get("redirect");
      if (next?.startsWith("/") && !next.startsWith("//")) return redirectTo(next);
      // A phone that hasn't been to a restaurant yet: the member's own, not the camera.
      const last = home === "/scan" ? await lastPlaceId(supabase) : null;
      if (!last) return redirectTo(home);
      const res = redirectTo(placeHome(last));
      res.cookies.set(PLACE_COOKIE, last, { path: "/", maxAge: 31536000, sameSite: "lax" });
      return res;
    }
  }

  return response;
}

export const config = {
  // Run on everything except Next internals and static assets.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif)$).*)",
  ],
};
