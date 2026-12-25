"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { useKept } from "@/lib/kept";
import { rmShort, signInLabel } from "@/lib/table-bill";
import { windowState } from "@/lib/hours";
import { useKlMinutes } from "@/lib/use-kl-minutes";
import { currencySymbol } from "@/lib/format";
import { pickSummary, type CartLine, type MenuItem } from "@/lib/order-types";
import type { VariantGroup } from "@/lib/menu-variants";
import DishNote from "./DishNote";
import { retry, plain, safeFetch, guestLabel, loadContact, outletLogos, allows, phoneOk, saveClaimToken, saveContact, toMenu, toOrderItem, type Banner, type GuestMenu, type OrderType, type PickupOutlet } from "@/lib/guest-order";
import type { AccountState } from "./AccountChip";
import { rememberPlace } from "@/lib/place";
import { storeNames } from "@/lib/places";
import JoinPrompt from "./JoinPrompt";
import { useCart } from "./cart-context";
import { useVisitCheck } from "./TableVisit";
import MenuSkeleton from "./MenuSkeleton";
import MenuView from "./MenuView";
import AddToCartSheet from "./AddToCartSheet";
import PickupTime from "./PickupTime";
import DeliveryAddress, { emptyDelivery, fetchQuote, type DeliveryInfo, type DeliveryState } from "./DeliveryAddress";
import { useSheet } from "./useSheet";
import SheetGrip, { sheetDrag } from "./SheetGrip";
import ActiveOrders from "@/components/customer/ActiveOrders";
import OfferRows from "./OfferRows";
import ViewCartBar from "./ViewCartBar";
import { VegToggle, useVegOnly } from "./Veg";
import OrderAgain from "./OrderAgain";
import { rebuild, type PastOrder } from "@/lib/reorder";
import { CartUpsell, PairNudge, goesWith, type Suggestions } from "./Upsell";
import DealsRow from "./DealsRow";
import { Was } from "./Price";
import type { PreorderOffer } from "@/lib/preorder";
import type { Deal } from "@/lib/deals";
import type { Season } from "@/lib/season";

// ponytail: BizEazy POS's guest_get_menu doesn't return a currency yet; every outlet is MYR today.
const CURRENCY = "MYR";

export default function GuestOrder(
  props: ({ token: string; outletId?: never } | { outletId: string; token?: never }) & {
    onlinePay?: boolean; // FPX is set up (Billplz); wallet credit works regardless
    billPay?: boolean; // table: the bill page takes online payments (BILL_SPLIT)
    initialMenu?: GuestMenu | null; // fetched by the server page, so the menu shows without a second round trip
    // Closed or past last orders: why ("Closed · opens 10am"), when it opens, and (pickup) if it takes orders for later.
    closed?: { text: string; opens: string | null; ahead: boolean } | null;
    season?: Season | null; // festive touches today, if any
    prepMinutes?: number | null; // pickup: the kitchen's usual prep time
  }
) {
  const router = useRouter();
  const cart = useCart();
  const [supabase] = useState(() => createClient());
  const [menu, setMenu] = useState<GuestMenu | null>(props.initialMenu ?? null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sheetItem, setSheetItem] = useState<MenuItem | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const k = `go:${props.token ?? props.outletId}:`;
  const [logoUrl, setLogoUrl] = useKept<string | null>(k + "logo", null);
  const [banners, setBanners] = useKept<Banner[]>(k + "banners", []);
  const [deals, setDeals] = useKept<Deal[]>(k + "deals", []);
  const [suggestions, setSuggestions] = useKept<Suggestions | null>(k + "suggestions", null);
  const [preorders, setPreorders] = useState<PreorderOffer[]>([]);
  const [nudge, setNudge] = useState<{ item: MenuItem; after: string } | null>(null);
  const [dropped, setDropped] = useState<string[]>([]); // kept-cart dishes this menu doesn't have (dine-in only, removed)
  const [soldOut, setSoldOut] = useState<string[]>([]); // cart dishes that sold out since they went in
  const [timedOff, setTimedOff] = useState<Record<string, string>>({}); // cart dishes whose serving hours ended: name -> hours
  const [vegOnly, setVegOnly] = useVegOnly();
  const [lastOrder, setLastOrder] = useKept<PastOrder | null>(k + "lastOrder", null);
  const [delivery, setDelivery] = useKept<DeliveryInfo | null>(k + "delivery", null); // null = this branch doesn't deliver
  const againDone = useRef(false);
  // Loyalty is per company: this branch's company, its points rate, and
  // whether the signed-in member has joined it.
  const [loyalty, setLoyalty] = useKept<{
    companyId: string;
    company: string;
    pointsPerRm: number | null; // null = the company runs no points programme
    member: boolean;
    joined: boolean;
    points: number;
  } | null>(k + "loyalty", null);

  // Keep an open menu in step with BizEazy POS (prices, order, sold out): refetch every
  // minute and whenever the phone comes back to the page.
  // ponytail: polling, not realtime; BizEazy POS's menu tables aren't ours to publish.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      supabase
        .rpc("guest_get_menu", props.token ? { p_token: props.token } : { p_outlet: props.outletId })
        .then(({ data }) => data && setMenu(data as GuestMenu));
    };
    // The tab bar prefetches this page, so the server's copy can be a few minutes old.
    refresh();
    const t = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [supabase, props.token, props.outletId]);

  // This outlet's offers (guests too), re-read the same way: a happy hour can start while the menu is open.
  const menuOutlet = menu?.outlet.id;
  useEffect(() => {
    if (!menuOutlet) return;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      supabase
        .rpc("wallet_banners", { p_outlet: menuOutlet })
        .then(({ data }) => Array.isArray(data) && setBanners(data as Banner[]));
    };
    refresh();
    const t = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [supabase, menuOutlet, setBanners]);

  // Pickup or delivery, chosen in the cart; the offers follow it. A WhatsApp link with ?delivery=1
  // starts on delivery (read before the effect below strips the query).
  const [mode, setMode] = useState<"pickup" | "delivery">("pickup");
  useEffect(() => {
    if (location.search.includes("delivery=1") || location.pathname.endsWith("/delivery")) setMode("delivery");
  }, []);

  // The bottom bar's cart button (or ?cart=1 from another page) opens the order.
  useEffect(() => {
    const open = () => setReviewing(true);
    window.addEventListener("bw:cart", open);
    return () => window.removeEventListener("bw:cart", open);
  }, []);
  // Once the kept cart is in: a sheet opened on an empty cart closes itself.
  useEffect(() => {
    if (!cart.ready || !location.search.includes("cart=1")) return;
    history.replaceState(history.state, "", location.pathname);
    setReviewing(true);
  }, [cart.ready]);

  useEffect(() => {
    (props.initialMenu
      ? Promise.resolve({ data: props.initialMenu, error: null })
      : retry(() => supabase.rpc("guest_get_menu", props.token ? { p_token: props.token } : { p_outlet: props.outletId }))
    ).then(({ data, error }) => {
        // Only BizEazy POS's own messages (raise exception -> P0001) are meant for guests; never a raw database error.
        if (error) return setLoadError(error.code === "P0001" ? error.message : "We can't find this restaurant. Check the link, or ask the staff for a new one.");
        const m = data as GuestMenu;
        setMenu(m);
        rememberPlace(m.outlet.id);
        outletLogos(supabase).then((logos) => setLogoUrl(logos[m.outlet.id] ?? null));
        supabase
          .rpc("wallet_deals", { p_outlet: m.outlet.id })
          .then(({ data }) => setDeals((data ?? []) as Deal[]));
        supabase
          .rpc("guest_menu_suggestions", { p_outlet: m.outlet.id })
          .then(({ data }) => data && setSuggestions(data as Suggestions));
        loadLoyalty(m.outlet.id);
        if (!props.token) {
          supabase
            .rpc("guest_preorder_offers", { p_outlet: m.outlet.id })
            .then(({ data }) => setPreorders((data ?? []) as PreorderOffer[]));
          supabase
            .rpc("guest_delivery_info", { p_outlet: m.outlet.id })
            .then(({ data }) => data && setDelivery(data as DeliveryInfo));
        }
      });

    async function loadLoyalty(outletId: string) {
      const [{ data: outlets }, { data: auth }] = await Promise.all([
        supabase.rpc("guest_list_outlets"),
        supabase.auth.getUser(),
      ]);
      const all = (outlets ?? []) as PickupOutlet[];
      const o = all.find((x) => x.id === outletId);
      if (!o) return;
      const { data: prog } = await supabase
        .from("loyalty_programs")
        .select("is_enabled, points_per_rm")
        .eq("company_id", o.company_id)
        .maybeSingle();
      const base = {
        companyId: o.company_id,
        company: storeNames(all.filter((x) => x.company_id === o.company_id).map((x) => x.name), o.company),
        pointsPerRm: prog?.is_enabled === false ? null : Number(prog?.points_per_rm ?? 1),
        member: false,
        joined: false,
        points: 0,
      };
      if (!auth.user) return setLoyalty(base);
      const [{ data: m }, { data: cm }, { data: acct }] = await Promise.all([
        supabase.from("members").select("id").maybeSingle(),
        supabase.from("company_members").select("company_id").eq("company_id", o.company_id).maybeSingle(),
        supabase.from("loyalty_accounts").select("points_balance").eq("company_id", o.company_id).maybeSingle(),
      ]);
      setLoyalty({ ...base, member: !!m, joined: !!cm, points: acct?.points_balance ?? 0 });
    }
  }, [supabase, props.token, props.outletId]);

  // Signed in: their last order at this outlet, for "Order again" (RLS: own orders only).
  const outletId = menu?.outlet.id;
  useEffect(() => {
    if (!loyalty?.member || !outletId) return;
    supabase
      .from("guest_orders")
      .select("id, created_at, items")
      .eq("outlet_id", outletId)
      .eq("status", "accepted")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => data?.items?.length && setLastOrder(data as PastOrder));
  }, [supabase, loyalty?.member, outletId]);

  const { items, groupsByItem } = useMemo(
    () => (menu ? toMenu(menu) : { items: [], groupsByItem: {} }),
    [menu]
  );
  // A kept cart meets today's menu: sold-out dishes leave it, prices follow the menu.
  const { sync, lines: cartLines } = cart;
  const restored = cartLines.length > 0;
  useEffect(() => {
    if (!items.length || !restored) return;
    // Same lookup as sync: combos are lines too.
    const byId = new Map(items.flatMap((i) => [i, ...(i.combos ?? [])]).map((i) => [i.id, i]));
    // Outside its serving hours (a combo goes by its dish): the hours, not "sold out" or "not on this menu".
    const hoursOf = (l: CartLine) => byId.get(l.item.comboOf ?? l.item.id)?.hours;
    const timed = cartLines.filter(hoursOf);
    if (timed.length) setTimedOff((d) => ({ ...d, ...Object.fromEntries(timed.map((l) => [l.item.name, hoursOf(l)!])) }));
    const gone = cartLines.filter((l) => !byId.has(l.item.id) && !hoursOf(l)).map((l) => l.item.name);
    if (gone.length) setDropped((d) => Array.from(new Set([...d, ...gone])));
    // Sold out since it went in: say so, rather than the line silently vanishing.
    const out = cartLines.filter((l) => byId.get(l.item.id)?.isAvailable === false && !hoursOf(l)).map((l) => l.item.name);
    if (out.length) setSoldOut((d) => Array.from(new Set([...d, ...out])));
    sync(items, groupsByItem);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cartLines is read once per menu/cart restore
  }, [items, groupsByItem, restored, sync]);

  // An open dish (or a suggestion) that just stopped being orderable closes: its card on the menu says why.
  useEffect(() => {
    const off = (id?: string) => items.find((i) => i.id === id)?.isAvailable === false;
    setSheetItem((i) => (off(i?.id) ? null : i));
    setNudge((n) => (off(n?.item.id) ? null : n));
  }, [items]);

  // Steamboat trays but no soup base: an item free with some categories (the soup
  // base) is what they need. A set that picks from the same options counts as having it.
  const missingBase = useMemo(() => {
    const base = items.find(
      (i) => i.freeFromSpend != null && i.isAvailable !== false && cart.lines.some((l) => l.item.categoryId && i.freeSpendCategoryIds?.includes(l.item.categoryId))
    );
    if (!base) return null;
    const groups = groupsByItem[base.id] ?? [];
    const ids = new Set(groups.map((g) => g.id));
    if (cart.lines.some((l) => l.item.id === base.id || (groupsByItem[l.item.id] ?? []).some((g) => ids.has(g.id)))) return null;
    return { item: base, groups };
  }, [items, groupsByItem, cart.lines]);

  // A dish just went into the cart: suggest the one most often ordered with it
  // here, for a few seconds. Lines already in the cart on arrival don't count.
  const counted = useRef<Record<string, number> | null>(null);
  useEffect(() => {
    const now: Record<string, number> = {};
    cart.lines.forEach((l) => (now[l.item.id] = (now[l.item.id] ?? 0) + l.quantity));
    const before = counted.current;
    counted.current = now;
    if (!before || !suggestions) return;
    const added = cart.lines.find((l) => now[l.item.id] > (before[l.item.id] ?? 0))?.item;
    const partner = added && (suggestions.pairs[added.id] ?? []).map((id) => items.find((i) => i.id === id)).find((i) => i && !now[i.id] && i.isAvailable !== false);
    if (added && partner) setNudge({ item: partner, after: added.name });
  }, [cart.lines, suggestions, items]);
  useEffect(() => {
    if (!nudge) return;
    const t = window.setTimeout(() => setNudge(null), 7000);
    return () => window.clearTimeout(t);
  }, [nudge]);

  // Where a pickup link was shared (?src=wa on WhatsApp links): kept for this tab, sent with the order.
  useEffect(() => {
    const src = new URLSearchParams(location.search).get("src");
    if (src) sessionStorage.setItem("bw_src", src.slice(0, 20));
  }, []);

  // From the restaurant page's "Order again" (?again=1): fill the cart once and open it.
  useEffect(() => {
    if (againDone.current || !lastOrder || !items.length || !location.search.includes("again=1")) return;
    againDone.current = true;
    const { lines } = rebuild(lastOrder, new Map(items.map((i) => [i.id, i])), groupsByItem, !menu?.table);
    lines.forEach((l) => cart.add(l.item, l.qty, l.sels));
    history.replaceState(history.state, "", location.pathname);
    if (lines.length) setReviewing(true);
  }, [lastOrder, items, groupsByItem, cart]);

  // From the restaurant page's Deals (?item= opens a dish, ?cat= jumps to a category), once.
  const linkDone = useRef(false);
  useEffect(() => {
    if (linkDone.current || !items.length) return;
    linkDone.current = true;
    const q = new URLSearchParams(location.search);
    const dish = items.find((i) => i.id === q.get("item") && i.isAvailable !== false);
    if (dish) setSheetItem(dish);
    else if (q.get("cat")) jumpToCategory(items, q.get("cat")!);
    if (q.has("item") || q.has("cat")) history.replaceState(history.state, "", location.pathname);
  }, [items]);

  if (loadError) {
    // ponytail: matches BizEazy POS's "…QR code is not valid." wording; a code from guest_get_menu would be sturdier.
    const badQr = !!props.token && /not valid/i.test(loadError);
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-[1.25rem] bg-white text-brand-700 shadow-md">
          <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Z" />
            <path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2M12 3v2" />
          </svg>
        </span>
        <h1 className="mt-5 text-2xl font-semibold text-slate-900">Can&apos;t order here right now</h1>
        <p className="mt-2 max-w-xs text-sm text-slate-600">{loadError}</p>
        {/* A bad QR has no table page to go to: scan again instead. */}
        <Link
          href={badQr ? "/scan" : props.token ? `/order/t/${props.token}` : `/s/${props.outletId}`}
          className="mt-6 rounded-full bg-brand-600 px-6 py-3 text-[15px] font-bold text-on shadow-sm transition hover:brightness-95 active:scale-[0.97]"
        >
          {badQr ? "Scan the QR again" : props.token ? "Call staff or see your table" : "Back to the restaurant"}
        </Link>
      </main>
    );
  }

  if (!menu) return <MenuSkeleton />;

  const byId = new Map(items.map((i) => [i.id, i]));
  const oneTap = new Map(items.filter((i) => !groupsByItem[i.id]?.length && !i.combos?.length).map((i) => [i.id, i]));
  // Vegetarian only (no switch when the menu has no vegetarian dishes, so it can't empty the page).
  const hasVeg = items.some((i) => i.vegetarian);
  const veg = vegOnly && hasVeg;
  const shown = veg ? items.filter((i) => i.vegetarian) : items;
  const popular = (suggestions?.popular ?? [])
    .map((id) => byId.get(id))
    .filter((i): i is MenuItem => !!i && i.isAvailable !== false && (!veg || !!i.vegetarian));
  // Best sellers are marked on the dishes themselves: first in a menu group "Best seller", the next two "Popular".
  // Groups of three dishes or fewer aren't marked (everything would carry a tag).
  const sizes = new Map<string, number>();
  shown.forEach((i) => sizes.set(i.category, (sizes.get(i.category) ?? 0) + 1));
  const seenIn = new Map<string, number>();
  const popularTag = new Map<string, string>();
  for (const i of popular) {
    const n = (seenIn.get(i.category) ?? 0) + 1;
    seenIn.set(i.category, n);
    if (n <= 3 && (sizes.get(i.category) ?? 0) > 3) popularTag.set(i.id, n === 1 ? "Best seller" : "Popular");
  }
  const addSuggested = (item: MenuItem) => {
    if (item.isAvailable === false) return; // sold out
    setNudge(null);
    // Dishes with choices (size, sugar…) open their sheet; the rest go straight in.
    if (groupsByItem[item.id]?.length || item.combos?.length) setSheetItem(item);
    else {
      cart.add(item, 1, []);
      navigator.vibrate?.(12);
    }
  };

  // Deals on this menu only (pickup leaves out dine-in-only dishes such as steamboat sets).
  // A dish outside its serving hours isn't offered as a deal either.
  const onMenu = deals.map((d) => ({ ...d, items: d.items.filter((i) => byId.has(i.id) && !byId.get(i.id)!.hours) })).filter((d) => d.items.length > 0);

  const account: AccountState = !loyalty
    ? null
    : loyalty.member
      ? {
          points: loyalty.points,
          joined: loyalty.joined,
          // At a table the points live on its Home; pickup has the restaurant page.
          href: props.token ? `/order/t/${props.token}` : `/s/${menu.outlet.id}?rewards=1`,
        }
      : "guest";

  // Closed now: only the own rider (nearby addresses, a time picked) delivers; Lalamove waits till it opens.
  const canDeliver = !!delivery && (!props.closed || !!delivery.own_km);
  const orderType: OrderType = props.token ? "dine_in" : mode === "delivery" && canDeliver ? "delivery" : "takeaway";
  // A promo code can be for some order types only: the others don't hear of its offer.
  const offers = banners.filter((b) => allows(b, orderType));

  // Same rules as the cart: pickup pays online; a table does by default, unless the order is under the online minimum.
  const payMin = Number(menu.tax.online_pay_min ?? 0);
  const paysOnline = !props.token || ((props.onlinePay ?? true) && !(cart.totalItems > 0 && cart.totalPrice < payMin));
  const codeHow = !paysOnline ? "counter" : !loyalty ? null : loyalty.member ? "auto" : "signin";

  // Shown on the menu and in the open cart, wherever the dish was taken out.
  const hoursNotice = Object.keys(timedOff).length > 0 && (
    <div className="flex items-start gap-3 rounded-2xl bg-amber-100 px-4 py-3 text-[15px] text-amber-800" role="status">
      <div className="flex-1 space-y-1">
        {Array.from(new Set(Object.values(timedOff))).map((h) => {
          const names = Object.keys(timedOff).filter((n) => timedOff[n] === h);
          return (
            <p key={h}>
              <b>{names.join(", ")}</b> {names.length > 1 ? "are" : "is"} {h.startsWith("A") && "only "}
              {h[0].toLowerCase() + h.slice(1)}, so {names.length > 1 ? "they were" : "it was"} taken out of your order.
            </p>
          );
        })}
      </div>
      <button type="button" onClick={() => setTimedOff({})} aria-label="Dismiss" className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold active:bg-amber-100/60">×</button>
    </div>
  );

  return (
    <div className="min-h-dvh bg-ink-50">
      {/* Came back to the menu with an order on the go: one tap to follow it. */}
      {loyalty?.member && <ActiveOrders names={{}} outletId={menu.outlet.id} variant="pill" />}
      {loyalty?.member && !loyalty.joined && loyalty.pointsPerRm !== null && (
        <JoinPrompt
          companyId={loyalty.companyId}
          company={loyalty.company}
          pointsPerRm={loyalty.pointsPerRm}
          onJoined={(points) => setLoyalty({ ...loyalty, joined: true, points })}
        />
      )}
      <MenuView
        title={menu.outlet.name}
        homeHref={props.token ? `/order/t/${props.token}` : `/s/${props.outletId}`}
        subtitle={menu.table ? `Table ${menu.table.label}` : delivery ? "Pickup or delivery" : "Pickup order"}
        logoUrl={logoUrl}
        season={props.season}
        account={account}
        items={shown}
        popularTag={popularTag}
        currency={CURRENCY}
        optionText={(i) => (groupsByItem[i.id] ?? []).flatMap((g) => g.options.map((o) => o.label)).join(" ")}
        onItemClick={addSuggested} // the +: no choices goes straight into the cart
        onItemOpen={(i) => i.isAvailable !== false && (setNudge(null), setSheetItem(i))}
        filter={
          (props.closed || lastOrder || hasVeg || dropped.length > 0 || soldOut.length > 0 || hoursNotice) && (
            <>
              {hoursNotice}
              {soldOut.length > 0 && (
                <div className="flex items-start gap-3 rounded-2xl bg-amber-100 px-4 py-3 text-[15px] text-amber-800" role="status">
                  <p className="flex-1">
                    <b>{soldOut.join(", ")}</b> just sold out, so {soldOut.length > 1 ? "they were" : "it was"} taken out of your order.
                  </p>
                  <button type="button" onClick={() => setSoldOut([])} aria-label="Dismiss" className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold active:bg-amber-100/60">×</button>
                </div>
              )}
              {dropped.length > 0 && (
                <div className="flex items-start gap-3 rounded-2xl bg-amber-100 px-4 py-3 text-[15px] text-amber-800" role="status">
                  <p className="flex-1">
                    <b>{dropped.join(", ")}</b> {dropped.length > 1 ? "aren't" : "isn't"} on this menu ({menu.table ? "this table" : "pickup and delivery"}), so {dropped.length > 1 ? "they were" : "it was"} taken out of your order. Dine-in only dishes can be ordered at the table.
                  </p>
                  <button type="button" onClick={() => setDropped([])} aria-label="Dismiss" className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold active:bg-amber-100/60">×</button>
                </div>
              )}
              {props.closed && <ClosedNotice {...props.closed} table={!!props.token} />}
              {lastOrder && (
                <OrderAgain order={lastOrder} byId={byId} groupsByItem={groupsByItem} currency={CURRENCY} packed={!menu.table} onView={() => setReviewing(true)} />
              )}
              {hasVeg && <VegToggle on={vegOnly} onChange={setVegOnly} />}
            </>
          )
        }
        intro={
          <>
            <OfferRows preorders={preorders} banners={offers} outletId={menu.outlet.id} table={!!props.token} code={codeHow} />
            <DealsRow
              deals={onMenu}
              onDish={(id) => {
                const i = byId.get(id);
                if (i && i.isAvailable !== false) setSheetItem(i);
              }}
              onCategory={(id) => jumpToCategory(shown, id)}
            />
          </>
        }
      />

      {/* A table opens the cart from its bottom bar; pickup has no bar, so it gets this. */}
      {!props.token && !reviewing && <ViewCartBar currency={CURRENCY} onClick={() => setReviewing(true)} />}

      <AnimatePresence>
        {nudge && !reviewing && !sheetItem && (
          <PairNudge
            key={nudge.item.id}
            item={nudge.item}
            after={nudge.after}
            currency={CURRENCY}
            onAdd={() => addSuggested(nudge.item)}
            onDismiss={() => setNudge(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {sheetItem && (
          <AddToCartSheet
            key="sheet"
            item={sheetItem}
            groupsByItem={groupsByItem}
            currency={CURRENCY}
            packed={!menu.table}
            onClose={() => setSheetItem(null)}
          />
        )}
        {reviewing && (
          <CartReview
            key="review"
            menu={menu}
            token={props.token}
            onlinePay={props.onlinePay ?? true}
            billPay={!!props.billPay}
            delivery={delivery}
            closed={props.closed ?? null}
            prepMinutes={props.prepMinutes ?? null}
            pointsPerRm={loyalty?.pointsPerRm ?? null}
            companyId={loyalty?.companyId ?? null}
            banners={offers}
            orderType={orderType}
            canDeliver={canDeliver}
            onMode={setMode}
            upsell={goesWith(cart.lines.map((l) => l.item), suggestions, oneTap, 4)}
            isOff={(id) => byId.get(id)?.isAvailable === false}
            missingBase={missingBase}
            notice={hoursNotice}
            onClose={() => setReviewing(false)}
            onPlaced={(id, paid) => {
              // The sheet would drop its history entry on close (history.back),
              // undoing this navigation; mark it gone first.
              history.replaceState({ ...history.state, sheet: false }, "");
              cart.clear();
              router.push(`/order/status/${id}?${paid ? "paid=1" : "placed=1"}`);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function CartReview({
  menu,
  token,
  onlinePay,
  billPay,
  delivery,
  closed,
  prepMinutes,
  upsell,
  isOff,
  missingBase,
  notice,
  pointsPerRm,
  companyId,
  banners,
  orderType,
  canDeliver,
  onMode,
  onClose,
  onPlaced,
}: {
  menu: GuestMenu;
  token?: string;
  onlinePay: boolean;
  billPay: boolean;
  delivery: DeliveryInfo | null;
  closed: { text: string; opens: string | null; ahead: boolean } | null;
  prepMinutes: number | null;
  upsell: MenuItem[];
  isOff: (id: string) => boolean;
  missingBase: { item: MenuItem; groups: VariantGroup[] } | null;
  notice: React.ReactNode; // dishes just taken out of the cart
  pointsPerRm: number | null;
  companyId: string | null;
  banners: Banner[]; // only those that allow this order type
  orderType: OrderType;
  canDeliver: boolean;
  onMode: (mode: "pickup" | "delivery") => void;
  onClose: () => void;
  onPlaced: (id: string, paid?: boolean) => void;
}) {
  const cart = useCart();
  const visitOk = useVisitCheck();
  const [supabase] = useState(() => createClient());
  const sym = currencySymbol(CURRENCY);
  useSheet(onClose);
  const drag = useDragControls();
  const [name, setName] = useState("");
  // Guests paying online: phone (Billplz needs it), email optional.
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  useEffect(() => {
    const c = loadContact();
    if (!c) return;
    setPhone(c.mobile);
    setEmail(c.email ?? "");
    setName((n) => n || c.name || "");
    setDs((d) => ({ ...d, name: d.name || c.name || "", phone: d.phone || c.mobile }));
  }, []);
  // Signed-in members order under the name they registered with.
  const [memberName, setMemberName] = useState<string | null>(null);
  useEffect(() => {
    supabase
      .from("members")
      .select("full_name, phone")
      .maybeSingle()
      .then(({ data }) => {
        setSignedIn(!!data);
        setMemberName(data?.full_name?.trim() || null);
        // The driver's name is the member's; the phone is the last one used here, else theirs.
        if (data) setDs((d) => ({ ...d, name: data.full_name?.trim() || d.name, phone: d.phone || data.phone || "" }));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on open
  }, [supabase]);
  // null until we know; a guest (false) gives their details before ordering.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  // The member's own vouchers here (RM off or a free item): one tap fills the promo box.
  const [vouchers, setVouchers] = useState<{ code: string; title: string; value: number | null; expires_at: string | null }[]>([]);
  useEffect(() => {
    if (!signedIn || !companyId) return;
    supabase
      .from("vouchers")
      .select("code, title, value, kind, expires_at, loyalty_rewards(menu_item_id)")
      .eq("company_id", companyId)
      .eq("status", "active")
      // A free item not linked to a dish can only be given at the counter (BizPos refuses it here).
      .then(({ data }) =>
        setVouchers(
          (data ?? []).filter((v) => {
            const r = v.loyalty_rewards as unknown as { menu_item_id: string | null } | { menu_item_id: string | null }[] | null;
            return v.kind !== "free_item" || !!(Array.isArray(r) ? r[0] : r)?.menu_item_id;
          })
        )
      );
  }, [supabase, signedIn, companyId]);
  // Paying online is the default (pickup always); the counter is the fallback.
  const [payWith, setPayWith] = useState<"counter" | "fpx">(onlinePay || !token ? "fpx" : "counter");
  const [note, setNote] = useState("");
  const [pickupAt, setPickupAt] = useState<string | null>(null); // null = now
  const [deliverAt, setDeliverAt] = useState<string | null>(null); // own rider only; null = as soon as possible
  const [ds, setDs] = useState<DeliveryState>(() => emptyDelivery());
  const [slotsRefresh, setSlotsRefresh] = useState(0);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id per submission, reused on retry so a flaky network never duplicates the order.
  const requestId = useRef<string | null>(null);

  const pickup = !token;
  const isDelivery = orderType === "delivery";
  const ownRider = isDelivery && !!ds.quote?.own; // Lalamove is as soon as possible only
  const riderOut = !closed && delivery?.own_now !== false; // false: the own rider isn't delivering now, so a time must be chosen
  // Same rule as guest_place_order: free when the food comes to the branch's "free above".
  const deliveryFee =
    isDelivery && ds.quote ? (ds.quote.free_above != null && cart.totalPrice >= ds.quote.free_above ? 0 : ds.quote.fee) : 0;
  // "Add RM8.00 more for free delivery": the branch's threshold, before an address is quoted too.
  const freeAbove = isDelivery ? ds.quote?.free_above ?? delivery?.free_above ?? null : null;
  // Guests paying for a delivery give their phone with the address.
  const payPhone = isDelivery ? ds.phone : phone;
  const payName = isDelivery ? ds.name : name;
  // Service charge is for dine-in only. The total is exact without SST (BizEazy POS rounds
  // the same way); SST depends on which dishes carry it, so then it's confirmed at payment.
  const service =
    !pickup && menu.tax.service_charge_enabled
      ? Math.round((Math.round(cart.totalPrice * 100) * Number(menu.tax.service_charge_rate)) / 100) / 100
      : 0;
  // BizEazy POS rounds the bill up to the outlet's step (RM50.38 -> RM50.40): show what will be charged.
  const stepSen = Math.round(Number(menu.tax.rounding_step ?? 0) * 100);
  const roundUp = (n: number) => {
    const s = Math.round(n * 100);
    return (stepSen > 0 ? Math.ceil(s / stepSen) * stepSen : s) / 100;
  };
  const due = menu.tax.sst_enabled ? null : roundUp(cart.totalPrice + service);
  const charges = [service > 0 && "service charge", menu.tax.sst_enabled && "SST"].filter(Boolean);
  // Small table orders pay at the counter: below the branch's minimum an online payment's
  // gateway fee costs more than it's worth. Pickup always pays online (the server forces it).
  const payMin = Number(menu.tax.online_pay_min ?? 0);
  const belowPayMin = !pickup && payMin > 0 && cart.totalPrice < payMin;
  const payNow = pickup || (payWith !== "counter" && !belowPayMin);
  // Same rule as guest_place_order: online payments under the branch's minimum (food only) pay a small fee.
  const smallMin = Number(menu.tax.small_order_min ?? 0);
  const smallFee = payNow && smallMin && cart.totalPrice < smallMin ? Number(menu.tax.small_order_fee ?? 0) : 0;
  // Closed now: tables can't order, delivery is off, and pickup needs a later time (none = wait till it opens).
  const shut = !!closed && !(pickup && (isDelivery ? ownRider && deliverAt : pickupAt));
  // A combo is an ordinary menu item, so the promo quote prices it by its own id.
  const quoteItems = cart.lines.map((l) => ({
    menu_item_id: l.item.id,
    quantity: l.quantity,
    modifier_ids: l.selections.map((s) => s.modifierId),
  }));

  // Pickup now: how long this cart takes, by kitchen station and how busy it is (a teh tarik isn't 20 min).
  const [eta, setEta] = useState<number | null>(null);
  const etaKey = pickup ? JSON.stringify(quoteItems.map(({ menu_item_id, quantity }) => [menu_item_id, quantity])) : "";
  useEffect(() => {
    if (!etaKey || etaKey === "[]") return;
    const t = window.setTimeout(() => {
      safeFetch("/api/order/eta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outlet_id: menu.outlet.id, items: (JSON.parse(etaKey) as [string, number][]).map(([menu_item_id, quantity]) => ({ menu_item_id, quantity })) }),
      })
        .then((r) => r.json())
        .then((b) => typeof b.minutes === "number" && setEta(b.minutes))
        .catch(() => {});
    }, 400);
    return () => window.clearTimeout(t);
  }, [etaKey, menu.outlet.id]);
  const readyIn = eta ?? prepMinutes;

  // Promo code, for orders paid here (at the counter, staff apply it). The server
  // prices it exactly as the POS will (discount before service charge and SST).
  type Quote = { code: string; label: string; subtotal: number; discount: number; service: number; sst: number; total: number };
  type Applied = Quote & { auto: boolean; key: string }; // key: the cart it was priced for
  const [codeInput, setCodeInput] = useState("");
  const [applied, setApplied] = useState<Applied | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [ended, setEnded] = useState<string | null>(null); // the automatic code the restaurant just refused
  // The customer's own code, and the ones they took off, for this order: closing the cart or a reload keeps them.
  const choiceKey = `bw_promo:${token ?? menu.outlet.id}`;
  const [choice, setChoice] = useState<{ own: string | null; off: string[] }>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(choiceKey) ?? "") as { own: string | null; off: string[] };
    } catch {
      return { own: null, off: [] };
    }
  });
  function choose(c: typeof choice | null) {
    if (c) setChoice(c);
    try {
      if (c) sessionStorage.setItem(choiceKey, JSON.stringify(c));
      else sessionStorage.removeItem(choiceKey);
    } catch {
      // Storage blocked: it still holds while the cart is open.
    }
  }
  const takeOff = (code: string) => {
    setApplied(null);
    choose({ own: null, off: [...choice.off, code] });
  };
  const fees = deliveryFee + smallFee;
  const cartKey = JSON.stringify([orderType, quoteItems]); // a code can be for pickup or delivery only
  const checkCode = async (code: string, auto: boolean) => {
    const { data, error } = await supabase.rpc("guest_check_promo", {
      p_payload: { ...(token ? { table_token: token } : { outlet_id: menu.outlet.id, order_type: orderType }), code, items: quoteItems },
    });
    return { quote: error ? null : { ...(data as Quote), auto, key: cartKey }, error };
  };
  async function applyPromo(code: string) {
    if (!code.trim()) return;
    setPromoBusy(true);
    setPromoError(null);
    const { quote, error } = await checkCode(code, false);
    setPromoBusy(false);
    if (!quote) return setPromoError(plain(error!.message));
    setEnded(null);
    setApplied(quote);
    choose({ ...choice, own: quote.code });
    setCodeInput("");
  }
  // Codes on banners that are on right now. The server may list a banner before it starts.
  const klNow = useKlMinutes();
  const onNow = Array.from(
    new Set(
      banners
        .filter((b) => b.promo_code?.trim() && windowState(b.show_from, b.show_until, klNow) === "on")
        .map((b) => b.promo_code!.replace(/\s/g, "").toUpperCase())
    )
  );
  // Never a reward voucher: spending one is the member's call.
  const autoCodes = onNow.filter((c) => !choice.off.includes(c) && !vouchers.some((v) => v.code === c)).join(",");
  // Keep the discount right as the cart, the payment and the offers change: re-price the customer's
  // own code, else use the banner code that takes off the most.
  useEffect(() => {
    if (!payNow || !signedIn || placing || !quoteItems.length) return;
    if (choice.own && applied?.code === choice.own && applied.key === cartKey) return;
    let live = true;
    const t = window.setTimeout(async () => {
      if (choice.own) {
        const { quote, error } = await checkCode(choice.own, false);
        if (!live) return;
        setApplied(quote);
        if (!quote) {
          setPromoError(plain(error!.message));
          choose({ ...choice, own: null });
        }
        return;
      }
      const quotes = await Promise.all(autoCodes.split(",").filter(Boolean).map((c) => checkCode(c, true)));
      if (!live) return;
      // Billplz takes RM1.00 or more: a code that goes under it would only block the order.
      const best = quotes.reduce<Applied | null>(
        (a, { quote: q }) => (q && Number(q.total) + fees >= 1 && Number(q.discount) > Number(a?.discount ?? 0) ? q : a),
        null
      );
      setApplied(best);
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- applied is what this sets
  }, [cartKey, payNow, signedIn, placing, autoCodes, choice.own, fees]);
  const promo = payNow && signedIn ? applied : null; // at the counter, staff apply it
  const repricing = !!promo && promo.key !== cartKey; // the total on screen is the last cart's
  const shown = promo
    ? { sub: Number(promo.subtotal), disc: Number(promo.discount), service: Number(promo.service), sst: Number(promo.sst), total: Number(promo.total) as number | null }
    : { sub: cart.totalPrice, disc: 0, service, sst: 0, total: due };
  const grand = shown.total === null ? null : Math.round((shown.total + deliveryFee + smallFee) * 100) / 100;
  const methods = (
    [
      onlinePay && !belowPayMin && (["fpx", "Pay now", "Online banking"] as const),
      !pickup && (["counter", "Pay at counter", "If you can't pay online"] as const),
    ] as const
  ).filter((m) => !!m) as (readonly ["counter" | "fpx", string, string])[];

  const guest = signedIn === false;
  // Points are on what's paid, as the points trigger counts it: after the discount, with
  // service charge and SST, plus the delivery fee.
  const paid = (shown.total ?? shown.sub - shown.disc + shown.service + shown.sst) + deliveryFee + smallFee;
  const earns = pointsPerRm !== null ? Math.floor(paid * pointsPerRm) : 0;

  // Centre it above the pinned Pay bar (plain focus() can leave it behind the bar).
  const toField = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.focus({ preventScroll: true });
  };

  async function place() {
    if (shut) return setError(closed!.ahead ? "Choose a pickup time." : closed!.text);
    // No details is fine, but then it's paid at the counter (pickup can't be).
    if (isDelivery) {
      if (!ds.quote) return setError(ds.quoting ? "Getting the delivery price. One moment." : ds.error ?? "Choose your delivery address first.");
      if (!ds.name.trim() || !phoneOk(ds.phone)) return setError("Add a name and phone number for the driver.");
      if (ownRider && !riderOut && !deliverAt) return setError("Choose a delivery time.");
    } else if (guest && payNow && (!name.trim() || !phoneOk(phone))) {
      // Take them to the field that's missing, not just a message by the button.
      toField(name.trim() ? "guest-phone" : "guest-name");
      return setError(pickup ? "Add your name and phone number to pay." : "Add your name and phone number to pay now, or choose Pay at counter.");
    }
    // Same check as the bill page's: a bad address would be saved and refill every form.
    if (guest && email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toField("guest-email");
      return setError("Check your email address.");
    }
    setPlacing(true);
    setError(null);
    setEnded(null);
    // A phone whose party has left this table: the page turns into "visit ended".
    if (!(await visitOk())) return setPlacing(false);
    // Lalamove holds a price for 5 minutes. Nearly gone: get a new one, and if it went up,
    // show it and let the customer decide (nobody pays a fee they didn't see).
    let dq = isDelivery ? ds.quote : null;
    if (dq && Date.parse(dq.expires_at) - Date.now() < 60_000) {
      try {
        const fresh = await fetchQuote(menu.outlet.id, { lat: ds.lat!, lng: ds.lng!, address: ds.address });
        setDs((d) => ({ ...d, quote: fresh }));
        if (fresh.fee > dq.fee) {
          setPlacing(false);
          return setError(`The delivery fee is now ${sym}${fresh.fee.toFixed(2)}. Tap Pay again to go ahead.`);
        }
        dq = fresh;
      } catch (e) {
        setPlacing(false);
        return setError((e as Error).message);
      }
    }
    requestId.current ??= crypto.randomUUID();
    const { data, error } = await supabase.rpc("guest_place_order", {
      p_payload: {
        request_id: requestId.current,
        ...(token ? { table_token: token } : { outlet_id: menu.outlet.id }),
        customer_name: memberName ?? (payName.trim() || (token ? guestLabel() : undefined)),
        // Guests' contact for the restaurant (BizEazy POS stores it once guest_place_order reads these).
        ...(guest && phoneOk(payPhone) && { customer_phone: payPhone.replace(/\D/g, ""), customer_email: email.trim() || undefined }),
        note: note.trim() || undefined,
        pay_now: payNow || undefined,
        ...(!token && { src: sessionStorage.getItem("bw_src") || undefined }),
        pickup_at: (isDelivery ? (dq?.own ? deliverAt : null) : pickupAt) || undefined,
        ...(dq && {
          delivery: {
            id: dq.id,
            name: ds.name.trim(),
            phone: ds.phone.replace(/\D/g, ""),
            unit: ds.unit.trim() || undefined,
            note: ds.note.trim() || undefined,
          },
        }),
        promo_code: promo?.code,
        items: cart.lines.map(toOrderItem),
      },
    });
    if (error) {
      setPlacing(false);
      if (pickupAt || deliverAt) setSlotsRefresh((n) => n + 1); // the time may have just filled up
      // They never typed this code, so no error about it: take it off and show the new total to confirm.
      if (promo?.auto && /promo code|use this code/i.test(error.message)) {
        takeOff(promo.code);
        return setEnded(promo.code);
      }
      // The menu changed after this page loaded: the database's own words are "X is not available for pickup. Please remove it or order it dine-in."
      const dineIn = /^(.+) is not available for pickup/.exec(error.message);
      return setError(dineIn ? `${dineIn[1]} is dine-in only. Take it out of your order, or order it at a table.` : plain(error.message));
    }
    requestId.current = null;
    choose(null); // the next order starts fresh
    if (guest && phoneOk(payPhone)) contact();
    // The long form for pickup: /a1bistro/order would lose the status page's way home and prep time.
    saveClaimToken(data.id, data.claim_token, token ? window.location.pathname : `/order/p/${menu.outlet.id}`, signedIn ? 0 : earns);
    if (data.status !== "awaiting_payment") return onPlaced(data.id);
    // Priced higher than the total they saw: the order page shows the amount, and they pay from there.
    if (grand !== null && Number(data.amount_due) > grand + 0.005) return onPlaced(data.id);

    // Paying now (pickup always): the kitchen only sees it once paid.
    const res = await safeFetch("/api/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: data.id, claim_token: data.claim_token, ...(guest && contact()) }),
    });
    const pay = await res.json().catch(() => ({}));
    if (pay.url) {
      // Emptying the cart would close this sheet, and closing it goes back in history,
      // which cancels the trip to Billplz. Stay open until the page is gone.
      leaving.current = true;
      cart.clear();
      return window.location.assign(pay.url);
    }
    // Couldn't open payment: the order page has a Pay button to retry.
    onPlaced(data.id);
  }

  // Saved for next time, and sent to Billplz (the receipt goes to the phone or email).
  function contact() {
    const c = { mobile: payPhone.trim(), name: payName.trim() || undefined, email: email.trim() || undefined };
    saveContact(c);
    return c;
  }

  const leaving = useRef(false);
  useEffect(() => {
    if (cart.totalItems > 0 || leaving.current) return;
    choose(null);
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.totalItems, onClose]);

  return (
    <>
      <motion.div
        className="fixed inset-0 z-40 bg-black/50"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[90dvh] max-w-md overflow-y-auto overscroll-contain rounded-t-sheet bg-white px-5 shadow-sheet"
        {...sheetDrag(drag, onClose)}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 32, stiffness: 340 }}
      >
        <SheetGrip drag={drag} />
        <div className="flex items-center justify-between">
          <h2 id="cart-title" className="text-2xl text-slate-900">
            Your order
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close and keep browsing"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200 active:scale-90"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>

        {notice && <div className="mb-3 mt-2">{notice}</div>}
        {memberName && (
          <p className="-mt-1 text-sm text-ink-500">
            Ordering as <span className="font-bold text-ink-900">{memberName}</span>
          </p>
        )}
        {pickup && delivery && (
          <div className="mt-4 grid grid-cols-2 gap-1 rounded-full bg-ink-100 p-1" role="radiogroup" aria-label="Pickup or delivery">
            {(["pickup", "delivery"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={(isDelivery ? "delivery" : "pickup") === m}
                disabled={m === "delivery" && !canDeliver}
                onClick={() => {
                  onMode(m);
                  setError(null);
                  setPromoError(null); // a refusal was about the other one
                }}
                className={`min-h-11 rounded-full text-sm font-bold leading-tight transition disabled:opacity-60 ${
                  (isDelivery ? "delivery" : "pickup") === m ? "bg-white text-ink-900 shadow-sm ring-1 ring-ink-200" : "text-ink-500"
                }`}
              >
                {m === "pickup" ? "Pickup" : "Delivery"}
                {m === "delivery" && closed && !canDeliver && (
                  <span className="block text-xs font-medium text-ink-500">{closed.opens ? `From ${closed.opens}` : "Not now"}</span>
                )}
              </button>
            ))}
          </div>
        )}
        {/* Right under the toggle, where choosing Delivery is decided. */}
        {freeAbove != null && freeAbove > 0 && (
          <div className="mt-3 rounded-2xl bg-ink-50 px-4 py-3" role="status">
            <p className="text-sm font-semibold text-ink-800">
              {cart.totalPrice >= freeAbove ? (
                <span className="text-emerald-700">Free delivery unlocked</span>
              ) : (
                <>
                  Add{" "}
                  <span className="font-bold tabular-nums text-brand-700">
                    {sym}
                    {(freeAbove - cart.totalPrice).toFixed(2)}
                  </span>{" "}
                  more for free delivery
                </>
              )}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-200" aria-hidden="true">
              <motion.div
                className={`h-full rounded-full ${cart.totalPrice >= freeAbove ? "bg-emerald-500" : "bg-brand-600"}`}
                initial={false}
                animate={{ width: `${Math.min(100, (cart.totalPrice / freeAbove) * 100)}%` }}
                transition={{ type: "spring", stiffness: 200, damping: 30 }}
              />
            </div>
          </div>
        )}

        {isDelivery && <DeliveryAddress outletId={menu.outlet.id} info={delivery!} value={ds} onChange={setDs} />}
        {ownRider && <PickupTime delivery hours={delivery?.own_hours?.length ? delivery.own_hours : delivery?.delivery_hours} outletId={menu.outlet.id} value={deliverAt} onChange={setDeliverAt} refresh={slotsRefresh} closed={!riderOut} />}
        {pickup && !isDelivery && <PickupTime outletId={menu.outlet.id} value={pickupAt} onChange={setPickupAt} refresh={slotsRefresh} closed={!!closed} prepMinutes={readyIn} />}
        <ul className="mt-3 divide-y divide-slate-100">
          {cart.lines.map((l) => (
            <li key={l.lineId} className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold text-slate-900">{l.item.name}</p>
                {l.selections.length > 0 && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    {pickSummary(l.selections)}
                  </p>
                )}
                {cart.lineTotal(l.lineId) === 0 && l.unitPrice > 0 ? (
                  <p className="mt-1 text-sm font-bold text-mint-700">
                    Free <Was>{sym}{(l.unitPrice * l.quantity).toFixed(2)}</Was>
                  </p>
                ) : (
                  <p className="mt-1 text-sm tabular-nums text-slate-700">
                    {sym}
                    {cart.lineTotal(l.lineId).toFixed(2)}
                    {(l.item.regularPrice ?? 0) > l.item.price && (
                      <Was className="ml-1.5">
                        {sym}
                        {(cart.lineTotal(l.lineId) + (l.item.regularPrice! - l.item.price) * l.quantity).toFixed(2)}
                      </Was>
                    )}
                  </p>
                )}
                <DishNote value={l.note ?? ""} onChange={(v) => cart.setNote(l.lineId, v)} name={l.item.name} className="-mb-2.5 mt-1" />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => cart.dec(l.lineId)}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-800 transition active:scale-90 disabled:opacity-40"
                  aria-label={`One less ${l.item.name}`}
                >
                  −
                </button>
                <span className="w-6 text-center text-base font-bold">{l.quantity}</span>
                <button
                  type="button"
                  onClick={() => cart.inc(l.lineId)}
                  disabled={l.quantity >= 50}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-800 transition active:scale-90 disabled:opacity-40"
                  aria-label={`One more ${l.item.name}`}
                >
                  +
                </button>
              </div>
            </li>
          ))}
        </ul>

        {missingBase && missingBase.groups.length === 1 && (
          <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
            <p className="text-sm font-bold text-amber-900">No {missingBase.item.name.toLowerCase()} yet. Which one?</p>
            <p className="text-xs text-amber-800">Already have one at the table? You can skip this.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {missingBase.groups[0].options.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    cart.add(missingBase.item, 1, [
                      { modifierId: m.id, group: missingBase.groups[0].label, option: m.label, priceDelta: m.priceDelta ?? 0 },
                    ])
                  }
                  className="min-h-11 rounded-full border border-amber-300 bg-white px-4 text-sm font-bold text-amber-900 transition active:scale-95"
                >
                  + {m.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* A quiet link like each dish's "Add a note"; it only becomes a box once opened. */}
        <details className="group mt-1 rounded-2xl open:mt-3 open:bg-ink-50 open:px-4 open:py-1" open={!!(note || (!memberName && !guest && name))}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-accent-700 group-open:font-bold group-open:text-ink-800 [&::-webkit-details-marker]:hidden">
            <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 group-open:hidden" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10.5 2.5l3 3L6 13H3v-3l7.5-7.5z" />
            </svg>
            {memberName || guest ? "Note for the whole order" : "Your name or a note for the kitchen"}
          </summary>
          {!memberName && !guest && (
            <label className="block pb-3">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">Your name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                autoComplete="given-name"
                placeholder={token ? "Leave blank and we'll call you a Guest number" : undefined}
                className="w-full rounded-2xl border-2 border-slate-100 bg-white px-4 py-3 text-base outline-none transition placeholder:text-ink-500 focus:border-accent-500"
              />
            </label>
          )}
          <label className="block pb-3">
            <span className={memberName || guest ? "sr-only" : "mb-1.5 block text-sm font-medium text-slate-700"}>Note for the kitchen</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
              rows={2}
              placeholder="e.g. Extra cutlery, sauce on the side"
              className="w-full resize-none placeholder:text-ink-500 rounded-2xl border-2 border-slate-100 bg-white px-4 py-3 text-base outline-none transition focus:border-accent-500"
            />
          </label>
        </details>

        <CartUpsell items={upsell} isOff={isOff} currency={CURRENCY} onAdd={(i) => cart.add(i, 1, [])} />

        {/* Paying online signed out: one row for all that signing in gives, then the fields for everyone else. */}
        {guest && payNow && (
          <button
            type="button"
            onClick={() => window.location.assign(`/login?redirect=${encodeURIComponent(`${location.pathname}?cart=1`)}`)}
            className="mt-5 flex min-h-12 w-full items-center gap-3 rounded-2xl bg-brand-50 px-4 py-2.5 text-left text-sm font-bold text-brand-700 transition hover:bg-brand-100 active:scale-[0.98]"
          >
            <span className="min-w-0 flex-1">
              {signInLabel(earns)}
              {onNow.length > 0 && (
                <span className="block text-xs font-semibold">
                  Use code <span className="font-mono tracking-wider">{onNow[0]}</span>
                </span>
              )}
            </span>
            <span aria-hidden="true">›</span>
          </button>
        )}

        {/* Before the total, so they're filled in by the time Pay is in view. */}
        {guest && !isDelivery && (
          <div className={`${payNow ? "mt-3" : "mt-5"} space-y-2 rounded-2xl bg-ink-50 p-4`}>
            <p className="text-sm font-bold text-ink-800">Your details</p>
            <input
              id="guest-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              autoComplete="name"
              required={payNow}
              placeholder={payNow ? "Name" : "Name (optional)"}
              aria-label={payNow ? "Name (required to pay now)" : "Name (optional)"}
              className="w-full rounded-xl bg-white px-4 py-3 text-base placeholder:text-ink-500"
            />
            <input
              id="guest-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required={payNow}
              placeholder={payNow ? "Phone number" : "Phone number (optional)"}
              aria-label={payNow ? "Phone number (required to pay now)" : "Phone number (optional)"}
              className="w-full rounded-xl bg-white px-4 py-3 text-base placeholder:text-ink-500"
            />
            <input
              id="guest-email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              autoComplete="email"
              placeholder="Email (optional)"
              aria-label="Email (optional)"
              className="w-full rounded-xl bg-white px-4 py-3 text-base placeholder:text-ink-500"
            />
          </div>
        )}

        {payNow && signedIn && (
          <div className="mt-5">
            {promo && (
              <div className="flex items-center gap-3 rounded-xl bg-emerald-50 px-4 py-1.5" role="status">
                <span className="min-w-0 flex-1 text-sm text-emerald-700">
                  <span className="font-mono font-bold tracking-wider">{promo.code}</span>
                  {promo.auto ? " applied automatically" : ` · ${promo.label}`}
                  {promo.auto && (
                    <span className="block text-xs tabular-nums">
                      {promo.label}, you save {sym}
                      {Number(promo.discount).toFixed(2)}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  disabled={placing}
                  onClick={() => takeOff(promo.code)}
                  aria-label={`Remove ${promo.code}`}
                  className="-mr-2 min-h-11 shrink-0 px-2 text-sm font-bold text-emerald-700 disabled:opacity-60"
                >
                  Remove
                </button>
              </div>
            )}
            {/* An automatic code leaves room for their own code or voucher. */}
            {(!promo || promo.auto) && (
              <div className={promo ? "mt-2" : ""}>
              {vouchers.length > 0 && (
                <ul className="mb-2 space-y-2" aria-label="Your vouchers">
                  {vouchers.map((v) => (
                    <li key={v.code}>
                      <button
                        type="button"
                        disabled={promoBusy || placing}
                        onClick={() => applyPromo(v.code)}
                        className="flex min-h-12 w-full items-center gap-3 rounded-2xl border-2 border-dashed border-emerald-500 bg-emerald-50 px-4 py-2 text-left transition active:scale-[0.98] disabled:opacity-60"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-emerald-700">
                            {v.value ? `${sym}${Number(v.value).toFixed(2).replace(/\.00$/, "")} off` : v.title}
                          </span>
                          <span className="block truncate text-xs text-emerald-700">
                            Your voucher{v.value ? ` · ${v.title}` : ""}
                            {v.expires_at &&
                              ` · use by ${new Date(new Date(v.expires_at).getTime() - 1).toLocaleDateString("en-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short" })}`}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-emerald-100 px-3.5 py-1.5 text-sm font-bold text-emerald-700">Use</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyPromo(codeInput);
                }}
                className="flex gap-2"
              >
                <input
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="Promo code"
                  aria-label="Promo code"
                  autoCapitalize="characters"
                  autoComplete="off"
                  className="min-w-0 flex-1 rounded-xl bg-ink-50 px-4 py-2.5 font-mono text-base uppercase tracking-wider text-ink-900 shadow-pressed placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-500"
                />
                <button
                  type="submit"
                  disabled={!codeInput.trim() || promoBusy || placing}
                  className="shrink-0 rounded-xl bg-ink-900 px-4 text-sm font-bold text-ink-50 transition active:scale-95 disabled:opacity-40"
                >
                  {promoBusy ? "…" : "Apply"}
                </button>
              </form>
              </div>
            )}
            {promoError && (
              <p role="alert" className="mt-1.5 text-xs font-semibold text-rose-700">
                {promoError}
              </p>
            )}
          </div>
        )}

        {onNow.length > 0 && !payNow && (
          <p className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            <span className="font-mono font-bold tracking-wider">{onNow[0]}</span> is on now. Tell staff when you pay.
          </p>
        )}
        {/* What the deals and the promo take off, in one line: the number people screenshot. */}
        {cart.saved + shown.disc > 0 && (
          <p className="mt-5 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12V4h8l10 10-8 8L3 12Z" />
              <circle cx="7.5" cy="8.5" r="1.5" />
            </svg>
            <span>
              You&apos;re saving{" "}
              <span className="font-bold tabular-nums">
                {sym}
                {(cart.saved + shown.disc).toFixed(2)}
              </span>{" "}
              on this order
            </span>
          </p>
        )}

        {(shown.disc > 0 || shown.service > 0 || isDelivery || smallFee > 0) && (
          <div className="mt-5 space-y-1 text-sm text-ink-500">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="tabular-nums">
                {sym}
                {shown.sub.toFixed(2)}
              </span>
            </div>
            {shown.disc > 0 && (
              <div className="flex justify-between font-semibold text-emerald-700">
                <span>Promo {promo?.code}</span>
                <span className="tabular-nums">
                  −{sym}
                  {shown.disc.toFixed(2)}
                </span>
              </div>
            )}
            {shown.service > 0 && (
              <div className="flex justify-between">
                <span>Service charge ({Number(menu.tax.service_charge_rate)}%)</span>
                <span className="tabular-nums">
                  {sym}
                  {shown.service.toFixed(2)}
                </span>
              </div>
            )}
            {shown.sst > 0 && (
              <div className="flex justify-between">
                <span>SST</span>
                <span className="tabular-nums">
                  {sym}
                  {shown.sst.toFixed(2)}
                </span>
              </div>
            )}
            {isDelivery && (
              <div className="flex justify-between">
                <span>Delivery fee</span>
                <span className="tabular-nums">
                  {!ds.quote ? (ds.error ? "Not available" : "Pick your address") : deliveryFee === 0 ? "Free" : `${sym}${deliveryFee.toFixed(2)}`}
                </span>
              </div>
            )}
            {smallFee > 0 && (
              <>
                <div className="flex justify-between">
                  <span>Small order fee</span>
                  <span className="tabular-nums">
                    {sym}
                    {smallFee.toFixed(2)}
                  </span>
                </div>
                <div className="rounded-2xl bg-ink-50 px-4 py-3" role="status">
                  <p className="text-sm font-semibold text-ink-800">
                    Add{" "}
                    <span className="font-bold tabular-nums text-brand-700">
                      {sym}
                      {(smallMin - cart.totalPrice).toFixed(2)}
                    </span>{" "}
                    more to skip this fee.
                  </p>
                </div>
              </>
            )}
          </div>
        )}
        {shown.total !== null && Math.abs(shown.total - (shown.sub - shown.disc + shown.service + shown.sst)) >= 0.005 && (
          <div className="mt-2 flex justify-between px-0 text-sm text-ink-500">
            <span>Rounding</span>
            <span className="tabular-nums">
              {sym}
              {(shown.total - (shown.sub - shown.disc + shown.service + shown.sst)).toFixed(2)}
            </span>
          </div>
        )}
        <div className={`flex items-baseline justify-between ${shown.disc > 0 || shown.service > 0 || isDelivery || smallFee > 0 ? "mt-2 border-t border-ink-100 pt-2" : "mt-5"}`}>
          <span className="text-sm text-ink-600">{grand !== null ? "Total" : "Subtotal"}</span>
          <span className="text-2xl font-bold tabular-nums text-ink-900">
            {sym}
            {(grand ?? shown.sub + deliveryFee + smallFee).toFixed(2)}
          </span>
        </div>
        <p className="mt-1 text-xs text-ink-500">
          {shown.total === null && `${charges.join(" and ")} added to the total. `}
          {isDelivery
            ? ds.quote?.own
              ? deliverAt
                ? "Paid now. Our rider brings it at the time you chose."
                : "Paid now. Our rider heads out the moment it's ready."
              : ds.error
              ? ""
              : "Paid now. We book a Lalamove driver as soon as the kitchen has your order."
            : pickup
            ? pickupAt
              ? "Paid now. The kitchen starts it shortly before your pickup time."
              : readyIn
                ? `Paid before it's made. Ready in about ${readyIn} min once you've paid.`
                : "Paid before it's made. The kitchen starts once you've paid."
            : payNow
              ? "Pay now and you can leave when you're done eating."
              : belowPayMin
                ? `Under ${rmShort(payMin)}, pay at the counter${billPay ? " or together from the Bill tab" : ""}.`
                : `Pay at the counter when you're done.${onNow.length ? "" : " Have a promo or voucher code? Give it to staff when you pay."}`}
        </p>

        {methods.length > 1 && (
          <fieldset className="mt-4">
            <legend className="mb-2 text-2xs font-semibold uppercase tracking-[0.14em] text-ink-500">Pay with</legend>
            <div className={`grid gap-2 ${methods.length > 2 ? "grid-cols-3" : "grid-cols-2"}`}>
              {methods.map(([value, label, hint]) => (
                <label
                  key={value}
                  className={`cursor-pointer rounded-xl px-3 py-2.5 transition has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent-500 ${
                    payWith === value ? "bg-brand-600 text-on shadow-sm" : "bg-ink-50 text-ink-800 shadow-well"
                  }`}
                >
                  <input
                    type="radio"
                    name="pay-with"
                    value={value}
                    checked={payWith === value}
                    onChange={() => {
                      setPayWith(value);
                      setError(null);
                    }}
                    className="sr-only"
                  />
                  <span className="block text-sm font-bold">{label}</span>
                  <span className={`block text-xs ${payWith === value ? "text-on" : "text-ink-500"}`}>{hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {earns > 0 && !(guest && payNow) && (
          <p className="mt-4 flex items-center gap-3 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-700 shadow-well">
            <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-brand-600" fill="currentColor" aria-hidden="true">
              <path d="M10 1.5l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.4l-5.1 2.7 1-5.6-4.1-4 5.7-.8L10 1.5Z" />
            </svg>
            <span>
              This order earns{" "}
              <strong className="font-bold">{earns.toLocaleString()} points</strong>
              {memberName ? "." : ". Sign in after you order to keep them."}
            </span>
          </p>
        )}

        {/* Pinned to the bottom of the sheet, however long the order gets. The error sits
            here too, so it is never hidden behind the button. */}
        <div className="sticky bottom-0 z-10 -mx-5 mt-5 bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_16px_-12px_rgb(0_0_0/0.18)]">
        {error && (
          <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {error}
          </p>
        )}
        {ended && !error && (
          <p role="alert" className="mb-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            {ended} can&apos;t be used any more, so we took it off.
            {grand !== null && ` Your total is now ${sym}${grand.toFixed(2)}.`} Tap Pay to go ahead.
          </p>
        )}
        <button
          type="button"
          onClick={place}
          disabled={placing || promoBusy || repricing || (shut && !closed!.ahead) || (isDelivery && !ds.quote)}
          className="min-h-14 w-full rounded-full bg-brand-600 px-5 py-2 text-base font-bold leading-tight text-on shadow-sm transition hover:brightness-95 active:scale-[0.97] disabled:opacity-60"
        >
          {shut && !closed!.ahead
            ? closed!.text
            : placing
            ? payNow
              ? "Opening payment…"
              : "Sending…"
            : error
              ? "Try again"
              : payNow
                ? (
                  <>
                    Pay{grand !== null && (!isDelivery || ds.quote) ? ` ${sym}${grand.toFixed(2)}` : ""}
                    {/* Small phones: "Pay RM17.00" stays on one line. */}
                    <span className="max-[359px]:hidden"> and place order</span>
                  </>
                )
                : "Place order"}
        </button>
        </div>
      </motion.div>
    </>
  );
}

// The menu while the branch is closed (or past last orders): it stays open to browse.
function ClosedNotice({ text, ahead, table }: { text: string; opens: string | null; ahead: boolean; table: boolean }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ink-400" aria-hidden="true" />
      <p className="text-sm text-ink-700">
        <span className="font-bold text-ink-900">{text.replace(/\.+$/, "")}.</span>{" "}
        {table
          ? "Ordering in the app is closed. Ask our staff if you need anything."
          : ahead
            ? "Order now and pick a time to collect it later."
            : "Have a look at the menu and order once we open."}
      </p>
    </div>
  );
}

// Scroll the menu to a category's section (MenuView marks each with data-category).
function jumpToCategory(items: MenuItem[], categoryId: string) {
  const name = items.find((i) => i.categoryId === categoryId)?.category;
  if (name) document.querySelector(`[data-category="${CSS.escape(name)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
}
