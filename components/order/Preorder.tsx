"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { pickSummary, type MenuItem } from "@/lib/order-types";
import { loadContact, phoneOk, saveClaimToken, saveContact, toMenu, toOrderItem, type GuestMenu, type PickupOutlet } from "@/lib/guest-order";
import { cutoffLabel, dayLabel, rm, saveSlot, windowLabel, type PreorderOffer } from "@/lib/preorder";
import { useCart } from "./cart-context";
import AddToCartSheet from "./AddToCartSheet";
import DeliveryAddress, { emptyDelivery, type DeliveryState } from "./DeliveryAddress";
import MenuSkeleton from "./MenuSkeleton";

// A restaurant's pre-order offer ("Year-End Feast"): its dishes only, a day, a time window,
// then delivery by its own rider (or pickup, if the offer allows), paid now. The database
// prices it (member price when signed in) and checks the day, cut-off, cap and distance.
// Its own cart (bw_cart:pre:<outlet>), apart from the normal pickup cart.
export default function Preorder({ outletId, offerId, initialMenu }: { outletId: string; offerId: string | null; initialMenu: GuestMenu | null }) {
  const router = useRouter();
  const cart = useCart();
  const [supabase] = useState(() => createClient());
  const [menu, setMenu] = useState<GuestMenu | null>(initialMenu);
  const [offers, setOffers] = useState<PreorderOffer[] | null>(null);
  const [outlet, setOutlet] = useState<{ name: string; lat: number; lng: number } | null>(null);
  const [member, setMember] = useState<{ name: string | null } | null | undefined>(undefined); // undefined: not known yet
  const [here, setHere] = useState(`/order/p/${outletId}?preorder=${offerId ?? ""}`);
  const [sheetItem, setSheetItem] = useState<MenuItem | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [win, setWin] = useState<string | null>(null);
  const [mode, setMode] = useState<"delivery" | "pickup">("delivery");
  const [ds, setDs] = useState<DeliveryState>(() => emptyDelivery());
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef<string | null>(null); // reused on retry: a flaky network never doubles the order

  const loadOffers = () =>
    supabase.rpc("guest_preorder_offers", { p_outlet: outletId }).then(({ data }) => setOffers((data ?? []) as PreorderOffer[]));

  useEffect(() => {
    setHere(location.pathname + location.search);
    const src = new URLSearchParams(location.search).get("src");
    if (src) sessionStorage.setItem("bw_src", src.slice(0, 20));
    if (!initialMenu) supabase.rpc("guest_get_menu", { p_outlet: outletId }).then(({ data }) => data && setMenu(data as GuestMenu));
    loadOffers();
    supabase.rpc("guest_list_outlets").then(({ data }) => {
      const o = ((data ?? []) as (PickupOutlet & { lat: number | null; lng: number | null })[]).find((x) => x.id === outletId);
      // ponytail: no store location set -> KL centre, only for address suggestions; the database checks the distance.
      if (o) setOutlet({ name: o.name, lat: o.lat ?? 3.139, lng: o.lng ?? 101.6869 });
    });
    const c = loadContact();
    if (c) {
      setPhone(c.mobile);
      setEmail(c.email ?? "");
      setName(c.name ?? "");
      setDs((d) => ({ ...d, name: c.name ?? "", phone: c.mobile }));
    }
    supabase
      .from("members")
      .select("full_name, phone")
      .maybeSingle()
      .then(({ data }) => {
        setMember(data ? { name: data.full_name?.trim() || null } : null);
        if (data) setDs((d) => ({ ...d, name: data.full_name?.trim() || d.name, phone: d.phone || data.phone || "" }));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, [supabase, outletId]);

  const offer = offers?.find((o) => o.id === offerId) ?? (offerId ? undefined : offers?.[0]);

  // The offer's dishes as menu items at the offer price (the member's when signed in), with
  // their normal option groups (sets have required choices).
  const { items, groupsByItem } = useMemo(() => {
    if (!offer || !menu) return { items: [] as MenuItem[], groupsByItem: {} };
    const m = toMenu(menu);
    const byId = new Map(m.items.map((i) => [i.id, i]));
    const items = offer.items.map((oi): MenuItem => {
      const base = byId.get(oi.menu_item_id);
      return {
        ...(base ?? { outletId, category: offer.name }),
        id: oi.menu_item_id,
        name: oi.name,
        description: oi.description,
        imageUrl: oi.image_url ?? base?.imageUrl ?? null,
        price: offer.is_member ? oi.member_price : oi.price,
        regularPrice: null, // no struck-out "was" price
        membersPrice: null,
        combos: undefined,
        isAvailable: oi.available && base?.isAvailable !== false,
      };
    });
    return { items, groupsByItem: m.groupsByItem };
  }, [offer, menu, outletId]);

  // Only this offer's dishes, at today's offer prices: anything else leaves the cart.
  const { sync } = cart;
  useEffect(() => {
    if (items.length) sync(items, groupsByItem);
  }, [items, groupsByItem, sync]);

  // One day: chosen for them. A day that closed (or a window that filled) since: choose again.
  const day = offer?.days.find((d) => d.date === date) ?? null;
  useEffect(() => {
    if (!offer) return;
    if (offer.days.length === 1 && !date) setDate(offer.days[0].date);
    if (date && !offer.days.some((d) => d.date === date)) setDate(null);
  }, [offer, date]);
  useEffect(() => {
    if (win && !day?.windows.some((w) => w.window === win && w.left !== 0)) setWin(null);
  }, [day, win]);

  if (offers && !offer) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
        <h1 className="text-2xl font-semibold text-ink-900">{offerId ? "This offer has ended" : "No pre-orders open right now"}</h1>
        <p className="mt-2 max-w-xs text-sm text-ink-600">
          {offerId ? "Orders for it have closed." : "Check back soon."} Have a look at the restaurant&apos;s menu instead.
        </p>
        <Link
          href={`/s/${outletId}`}
          className="mt-6 rounded-full bg-brand-600 px-6 py-3 text-[15px] font-bold text-on shadow-sm transition hover:brightness-95 active:scale-[0.97]"
        >
          Back to the restaurant
        </Link>
      </main>
    );
  }
  if (!offer || !menu) return <MenuSkeleton />;

  const signIn = `/login?redirect=${encodeURIComponent(here)}`;
  const guest = member === null;
  const delivering = mode === "delivery";
  const fee = delivering ? Number(offer.delivery_fee) : 0;
  // BizEazy POS rounds the bill up to the outlet's step; SST (if any) is added at payment.
  const step = Math.round(Number(menu.tax.rounding_step ?? 0) * 100);
  const total = (() => {
    const s = Math.round((cart.totalPrice + fee) * 100);
    return (step > 0 ? Math.ceil(s / step) * step : s) / 100;
  })();
  const inCart = (id: string) => cart.lines.filter((l) => l.item.id === id).reduce((n, l) => n + l.quantity, 0);
  const add = (item: MenuItem) => {
    if (item.isAvailable === false) return;
    if (groupsByItem[item.id]?.length) setSheetItem(item);
    else {
      cart.add(item, 1, []);
      navigator.vibrate?.(12);
    }
  };

  async function place() {
    if (!offer) return;
    if (!cart.lines.length) return setError(`Add ${offer.items.length > 1 ? "a dish" : offer.items[0].name} first.`);
    if (!date || !win) return setError(!date ? "Choose a day." : "Choose a time.");
    if (delivering) {
      if (ds.lat == null || ds.lng == null) return setError("Choose your delivery address.");
      if (ds.error) return setError(ds.error);
      if (!ds.name.trim() || !phoneOk(ds.phone)) return setError("Add a name and phone number for the rider.");
    } else if (guest && !phoneOk(phone)) return setError("Add your phone number to pay.");
    setPlacing(true);
    setError(null);
    const payPhone = delivering ? ds.phone : phone;
    const payName = delivering ? ds.name : name;
    requestId.current ??= crypto.randomUUID();
    const { data, error } = await supabase.rpc("guest_place_order", {
      p_payload: {
        request_id: requestId.current,
        outlet_id: outletId,
        customer_name: member?.name ?? (payName.trim() || undefined),
        ...(guest && phoneOk(payPhone) && { customer_phone: payPhone.replace(/\D/g, ""), customer_email: email.trim() || undefined }),
        note: note.trim() || undefined,
        pay_now: true,
        src: sessionStorage.getItem("bw_src") || undefined,
        preorder: { offer_id: offer.id, date, window: win },
        ...(delivering && {
          delivery: {
            name: ds.name.trim(),
            phone: ds.phone.replace(/\D/g, ""),
            address: ds.address,
            unit: ds.unit.trim() || undefined,
            note: ds.note.trim() || undefined,
            lat: ds.lat,
            lng: ds.lng,
          },
        }),
        items: cart.lines.map(toOrderItem),
      },
    });
    if (error) {
      setPlacing(false);
      loadOffers(); // a window may have just filled, or the day closed
      return setError(error.message); // the database's own words ("Only 3 left for that time…")
    }
    requestId.current = null;
    const c = guest && phoneOk(payPhone) ? { mobile: payPhone.trim(), name: payName.trim() || undefined, email: email.trim() || undefined } : null;
    if (c) saveContact(c);
    saveClaimToken(data.id, data.claim_token, `/order/p/${outletId}`);
    saveSlot(data.id, { date, window: win, delivery: delivering });
    if (data.status !== "awaiting_payment") {
      cart.clear();
      return router.push(`/order/status/${data.id}?placed=1`);
    }
    const res = await fetch("/api/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: data.id, claim_token: data.claim_token, ...(c ?? {}) }),
    });
    const pay = await res.json().catch(() => ({}));
    cart.clear();
    if (pay.url) return window.location.assign(pay.url);
    router.push(`/order/status/${data.id}`); // its Pay button retries
  }

  const chip = (on: boolean) =>
    `min-h-12 rounded-2xl px-3 py-2 text-left text-sm font-bold leading-tight transition active:scale-[0.97] disabled:active:scale-100 ${
      on ? "bg-brand-600 text-on shadow-sm" : "bg-white text-ink-900 shadow-sm disabled:bg-ink-100 disabled:text-ink-400 disabled:shadow-none"
    }`;
  const input = "w-full rounded-xl bg-white px-4 py-3 text-base outline-none placeholder:text-ink-400";

  return (
    <div className="min-h-dvh bg-ink-50">
      <main className="mx-auto max-w-md px-4 pb-[calc(9rem+env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <Link
            href={`/s/${outletId}`}
            aria-label="Back to the restaurant"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-ink-800 shadow-sm active:scale-90"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 3 5 8l5 5" />
            </svg>
          </Link>
          <p className="min-w-0 truncate text-sm font-semibold text-ink-600">{outlet?.name ?? menu.outlet.name}</p>
        </div>

        {/* The offer */}
        <section className="mt-4 rounded-3xl bg-white p-5 shadow-sm">
          {offer.label && <span className="inline-block rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">{offer.label}</span>}
          <h1 className="mt-2 text-[1.75rem] font-semibold leading-tight tracking-[-0.03em] text-ink-900">{offer.name}</h1>
          {offer.note && <p className="mt-1 text-sm text-ink-600">{offer.note}</p>}
          <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-ink-800">
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-accent-600" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" />
              <path d="M12 7.5V12l3 2" />
            </svg>
            {cutoffLabel((day ?? offer.days[0]).closes_at)}
          </p>
          <p className="mt-1 text-sm text-ink-600">
            {offer.allow_pickup ? "Delivery or pickup" : "Delivered by our own rider"} · {offer.days.map((d) => dayLabel(d.date)).join(", ")}
          </p>
        </section>

        {/* 1. The dishes */}
        <h2 className="mb-2 mt-6 text-2xs font-semibold uppercase tracking-[0.14em] text-ink-500">Choose</h2>
        <ul className="space-y-3">
          {items.map((item) => {
            const oi = offer.items.find((o) => o.menu_item_id === item.id)!;
            const n = inCart(item.id);
            const off = item.isAvailable === false;
            return (
              <li key={item.id} className={`flex gap-3 rounded-3xl bg-white p-4 shadow-sm ${off ? "opacity-60" : ""}`}>
                {item.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-cover" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold text-ink-900">{item.name}</p>
                  {item.description && <p className="mt-0.5 line-clamp-3 text-sm text-ink-600">{item.description}</p>}
                  {offer.is_member ? (
                    <p className="mt-2 text-sm text-ink-700">
                      <span className="text-base font-bold tabular-nums text-ink-900">{rm(oi.member_price)}</span>
                      <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">Member price</span>
                    </p>
                  ) : oi.member_price < oi.price ? (
                    <p className="mt-2 text-sm text-ink-700">
                      <span className="text-base font-bold tabular-nums text-ink-900">{rm(oi.price)}</span>, or{" "}
                      <span className="font-bold tabular-nums text-brand-700">{rm(oi.member_price)}</span> when you sign in
                    </p>
                  ) : (
                    <p className="mt-2 text-base font-bold tabular-nums text-ink-900">{rm(oi.price)}</p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => add(item)}
                      disabled={off}
                      className="min-h-11 rounded-full bg-brand-600 px-5 text-sm font-bold text-on shadow-sm transition active:scale-95 disabled:bg-ink-200 disabled:text-ink-500"
                    >
                      {off ? "Sold out" : n ? "Add another" : "Add"}
                    </button>
                    {!offer.is_member && oi.member_price < oi.price && member !== undefined && (
                      <Link href={signIn} className="inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-bold text-brand-700 ring-1 ring-brand-200 active:scale-95">
                        Sign in
                      </Link>
                    )}
                    {n > 0 && <span className="text-sm font-semibold text-ink-600">{n} in your order</span>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {/* 2. The day, then 3. the time */}
        <h2 className="mb-2 mt-6 text-2xs font-semibold uppercase tracking-[0.14em] text-ink-500">Day</h2>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Day">
          {offer.days.map((d) => (
            <button
              key={d.date}
              type="button"
              role="radio"
              aria-checked={date === d.date}
              onClick={() => {
                setDate(d.date);
                setError(null);
              }}
              className={chip(date === d.date)}
            >
              {dayLabel(d.date)}
            </button>
          ))}
        </div>
        {day && (
          <>
            <h2 className="mb-2 mt-5 text-2xs font-semibold uppercase tracking-[0.14em] text-ink-500">Time</h2>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Time">
              {day.windows.map((w) => (
                <button
                  key={w.window}
                  type="button"
                  role="radio"
                  aria-checked={win === w.window}
                  disabled={w.left === 0}
                  onClick={() => {
                    setWin(w.window);
                    setError(null);
                  }}
                  className={chip(win === w.window)}
                >
                  {windowLabel(w.window)}
                  {(w.left === 0 || (w.left !== null && w.left <= 10)) && (
                    <span className={`block text-xs font-medium ${win === w.window ? "text-on/80" : w.left === 0 ? "text-ink-400" : "text-amber-700"}`}>
                      {w.left === 0 ? "Full" : `${w.left} left`}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </>
        )}

        {/* 4. Delivery (or pickup) */}
        {offer.allow_pickup && (
          <div className="mt-6 grid grid-cols-2 gap-1 rounded-full bg-ink-100 p-1" role="radiogroup" aria-label="Delivery or pickup">
            {(["delivery", "pickup"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                className={`min-h-11 rounded-full text-sm font-bold transition ${mode === m ? "bg-white text-ink-900 shadow-sm ring-1 ring-ink-200" : "text-ink-500"}`}
              >
                {m === "delivery" ? "Delivery" : "Pickup"}
              </button>
            ))}
          </div>
        )}
        {delivering && outlet && (
          <DeliveryAddress
            outletId={outletId}
            info={{ max_km: Number(offer.delivery_km), free_above: null, lat: outlet.lat, lng: outlet.lng }}
            value={ds}
            onChange={setDs}
            priced={false}
          />
        )}
        {!delivering && guest && (
          <div className="mt-4 space-y-2 rounded-2xl bg-ink-50 p-4 shadow-well">
            <p className="text-sm font-bold text-ink-800">Your details</p>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" required placeholder="Phone number" aria-label="Phone number (required to pay)" className={input} />
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" placeholder="Name (optional)" aria-label="Name (optional)" className={input} />
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" placeholder="Email (optional)" aria-label="Email (optional)" className={input} />
          </div>
        )}

        {/* The order */}
        {cart.lines.length > 0 && (
          <section className="mt-6 rounded-3xl bg-white px-4 py-2 shadow-sm">
            <ul className="divide-y divide-ink-100">
              {cart.lines.map((l) => (
                <li key={l.lineId} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-bold text-ink-900">{l.item.name}</p>
                    {l.selections.length > 0 && <p className="mt-0.5 text-xs text-ink-500">{pickSummary(l.selections)}</p>}
                    <p className="mt-1 text-sm tabular-nums text-ink-700">{rm(cart.lineTotal(l.lineId))}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => cart.dec(l.lineId)} aria-label={`One less ${l.item.name}`} className="flex h-10 w-10 items-center justify-center rounded-full bg-ink-100 text-lg font-bold text-ink-800 active:scale-90">
                      −
                    </button>
                    <span className="w-6 text-center text-base font-bold">{l.quantity}</span>
                    <button type="button" onClick={() => cart.inc(l.lineId)} disabled={l.quantity >= 50} aria-label={`One more ${l.item.name}`} className="flex h-10 w-10 items-center justify-center rounded-full bg-ink-100 text-lg font-bold text-ink-800 active:scale-90 disabled:opacity-40">
                      +
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="space-y-1 border-t border-ink-100 py-3 text-sm text-ink-600">
              {delivering && (
                <div className="flex justify-between">
                  <span>Delivery</span>
                  <span className="tabular-nums">{fee === 0 ? "Free" : rm(fee)}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between">
                <span>Total</span>
                <span className="text-xl font-bold tabular-nums text-ink-900">{rm(total)}</span>
              </div>
              {menu.tax.sst_enabled && <p className="text-xs text-ink-500">SST is added at payment.</p>}
            </div>
            <label className="block pb-3">
              <span className="mb-1.5 block text-sm font-medium text-ink-700">Note for the kitchen (optional)</span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} rows={2} className="w-full resize-none rounded-2xl bg-ink-50 px-4 py-3 text-base outline-none" />
            </label>
          </section>
        )}
      </main>

      {/* Pay, pinned: the slot it's for and any error sit with the button. */}
      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_16px_-12px_rgb(0_0_0/0.18)]">
        {error && (
          <p role="alert" className="mb-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {error}
          </p>
        )}
        {date && win && !error && (
          <p className="mb-2 text-center text-sm font-semibold text-ink-700">
            {delivering ? "Delivering" : "Pickup"} {dayLabel(date)}, {windowLabel(win)}
          </p>
        )}
        <button
          type="button"
          onClick={place}
          disabled={placing}
          className="min-h-14 w-full rounded-full bg-brand-600 px-5 text-base font-bold text-on shadow-sm transition hover:brightness-95 active:scale-[0.97] disabled:opacity-60"
        >
          {placing ? "Opening payment…" : cart.lines.length ? `Pay ${rm(total)} and pre-order` : "Add to start your pre-order"}
        </button>
      </div>

      <AnimatePresence>
        {sheetItem && <AddToCartSheet key="sheet" item={sheetItem} groupsByItem={groupsByItem} currency="MYR" packed onClose={() => setSheetItem(null)} />}
      </AnimatePresence>
    </div>
  );
}
