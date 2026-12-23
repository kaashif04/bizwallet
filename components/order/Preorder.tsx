"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion, useDragControls } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { pickSummary, type MenuItem } from "@/lib/order-types";
import { plain, safeFetch, loadContact, phoneOk, saveClaimToken, saveContact, toMenu, toOrderItem, type GuestMenu, type PickupOutlet } from "@/lib/guest-order";
import { cutoffLabel, cutoffRule, dayLabel, deliveryLine, mealName, offerImage, rm, shortWindow, splitPax, unit, windowLabel, windowStarted, type PreorderOffer } from "@/lib/preorder";
import { useCart } from "./cart-context";
import AddToCartSheet from "./AddToCartSheet";
import DeliveryAddress, { emptyDelivery, type DeliveryState } from "./DeliveryAddress";
import MenuSkeleton from "./MenuSkeleton";
import { OfferPicture, OfferPrice } from "./PreorderCard";
import { Was } from "./Price";
import { useSheet } from "./useSheet";
import SheetGrip, { sheetDrag } from "./SheetGrip";

// A restaurant's pre-order offer ("Year-End Feast"): 1 a day, 2 a time, 3 the offer's dishes,
// then (next screen) delivery by its own rider or pickup, paid now. The database prices it
// (member price when signed in) and checks the day, cut-off, cap and distance.
// Its own cart (bw_cart:pre:<outlet>), apart from the normal pickup cart.

// Type: 26 title, 18 section, 15-16 body, 13 small. Spacing on an 8px scale, 20px sides.
const press = "transition duration-200 motion-safe:active:scale-[0.98]";
const primary = `flex min-h-12 items-center justify-center rounded-full bg-brand-600 px-6 text-base font-bold text-on disabled:opacity-60 ${press}`;

export default function Preorder({ outletId, offerId, initialMenu }: { outletId: string; offerId: string | null; initialMenu: GuestMenu | null }) {
  const cart = useCart();
  const [supabase] = useState(() => createClient());
  const [menu, setMenu] = useState<GuestMenu | null>(initialMenu);
  const [offers, setOffers] = useState<PreorderOffer[] | null>(null);
  const [outlet, setOutlet] = useState<{ name: string; lat: number; lng: number } | null>(null);
  const [member, setMember] = useState<{ name: string | null; phone: string | null } | null | undefined>(undefined); // undefined: not known yet
  const [sheetItem, setSheetItem] = useState<MenuItem | null>(null);
  const [more, setMore] = useState<MenuItem | null>(null); // a dish's full description
  const [date, setDate] = useState<string | null>(null);
  const [win, setWin] = useState<string | null>(null);
  const [checkout, setCheckout] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ds, setDs] = useState<DeliveryState>(() => emptyDelivery());
  const [contact, setContact] = useState({ phone: "", name: "", email: "" });
  const steps = useRef<(HTMLElement | null)[]>([]);

  const loadOffers = () =>
    supabase.rpc("guest_preorder_offers", { p_outlet: outletId }).then(({ data }) => setOffers((data ?? []) as PreorderOffer[]));

  useEffect(() => {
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
      setContact({ phone: c.mobile, name: c.name ?? "", email: c.email ?? "" });
      setDs((d) => ({ ...d, name: c.name ?? "", phone: c.mobile }));
    }
    supabase
      .from("members")
      .select("full_name, phone")
      .maybeSingle()
      .then(({ data }) => {
        const name = data?.full_name?.trim() || null;
        const phone = data?.phone?.trim() || null;
        setMember(data ? { name, phone } : null);
        if (data) {
          setDs((d) => ({ ...d, name: name || d.name, phone: d.phone || phone || "" }));
          setContact((c) => ({ ...c, name: name || c.name, phone: phone || c.phone }));
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, [supabase, outletId]);

  const offer = offers?.find((o) => o.id === offerId) ?? (offerId ? undefined : offers?.[0]);

  // The offer's dishes as menu items at the offer price (the member's when signed in), with
  // their normal option groups (sets have required choices).
  const { items, groupsByItem } = useMemo(() => {
    if (!offer || !menu) return { items: [] as MenuItem[], groupsByItem: {} };
    const m = toMenu(menu);
    // A pre-order is for another day: today's serving hours don't apply.
    const byId = new Map(m.items.filter((i) => !i.hours).map((i) => [i.id, i]));
    const items = offer.items.map((oi): MenuItem => {
      const base = byId.get(oi.menu_item_id);
      return {
        ...(base ?? { outletId, category: offer.name }),
        id: oi.menu_item_id,
        name: oi.name,
        description: oi.description,
        imageUrl: oi.image_url ?? base?.imageUrl ?? null,
        price: offer.is_member ? oi.member_price : oi.price,
        regularPrice: oi.list_price > (offer.is_member ? oi.member_price : oi.price) ? Number(oi.list_price) : null, // struck out in checkout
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
    if (win && !day?.windows.some((w) => w.window === win && w.left !== 0 && !windowStarted(day.date, w.window))) setWin(null);
  }, [day, win]);

  if (offers && !offer) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 text-center">
        <h1 className="text-[1.625rem] font-bold text-ink-900">{offerId ? "This offer has ended" : "No pre-orders open right now"}</h1>
        <p className="mt-2 max-w-xs text-[15px] text-ink-600">
          {offerId ? "Orders for it have closed." : "Check back soon."} Have a look at the restaurant&apos;s menu instead.
        </p>
        <Link href={`/s/${outletId}`} className={`mt-6 ${primary}`}>
          Back to the restaurant
        </Link>
      </main>
    );
  }
  if (!offer || !menu) return <MenuSkeleton />;

  const noun = unit(offer);
  const count = cart.totalItems;
  const subtotal = cart.totalPrice;
  const full = (d: (typeof offer.days)[number]) => d.windows.every((w) => w.left === 0);
  const add = (item: MenuItem) => {
    if (item.isAvailable === false) return;
    if (groupsByItem[item.id]?.length) setSheetItem(item);
    else {
      cart.add(item, 1, []);
      navigator.vibrate?.(12);
    }
  };
  const less = (id: string) => {
    const last = [...cart.lines].reverse().find((l) => l.item.id === id);
    if (last) cart.dec(last.lineId);
  };

  // Continue: everything for step 1 to 3 is there, else show the step that isn't.
  function next() {
    const missing = !date ? 0 : !win ? 1 : !count ? 2 : -1;
    if (missing >= 0) {
      setError(missing === 0 ? "Pick a day first." : missing === 1 ? "Pick a time." : `Add a ${noun} to continue.`);
      steps.current[missing]?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setError(null);
    setCheckout(true);
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh bg-ink-50">
        <main className="mx-auto max-w-md pb-[calc(7rem+env(safe-area-inset-bottom))]">
          {/* Hero: the picture, the name and the days. Nothing else. */}
          <OfferPicture src={offerImage(offer)} eager className="aspect-[16/10] min-h-[15rem] w-full min-[448px]:rounded-b-[1.25rem]">
            <Link
              href={`/s/${outletId}`}
              aria-label={`Back to ${outlet?.name ?? menu.outlet.name}`}
              className={`absolute left-5 top-[max(1rem,env(safe-area-inset-top))] flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-ink-900 ${press}`}
            >
              <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M10 3 5 8l5 5" />
              </svg>
            </Link>
            <div className="absolute bottom-5 left-5 w-[75%]">
              <h1 className="text-[1.625rem] font-bold leading-tight tracking-[-0.02em] text-on">{offer.name}</h1>
              <p className="mt-1 text-[15px] font-medium text-on/90">{offer.days.map((d) => dayLabel(d.date).replace(/ /g, "\u00a0")).join("\u00a0· ")}</p>
            </div>
          </OfferPicture>

          <div className="space-y-8 px-5 pt-6">
            {/* Why trust it, then the small print behind one tap. */}
            <section className="space-y-3">
              <ul className="grid grid-cols-3 gap-2 text-center">
                {[
                  [deliveryLine(offer), "M3 7h11v8H3zM14 10h4l3 3v2h-7M7 18a1.5 1.5 0 1 0 0-.01M17 18a1.5 1.5 0 1 0 0-.01"],
                  ["Cooked fresh for your slot", "M12 3c1 3 4 4.5 4 8a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-4 0-7ZM5 21h14"],
                  ["Secure payment", "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3"],
                ].map(([text, d]) => (
                  <li key={text} className="flex flex-col items-center gap-1.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-accent-600">
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d={d} />
                      </svg>
                    </span>
                    <span className="text-[13px] leading-snug text-ink-700">{text}</span>
                  </li>
                ))}
              </ul>
              <details className="group rounded-2xl bg-white px-4">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-[15px] font-semibold text-ink-900">
                  Details
                  <svg viewBox="0 0 16 16" className="h-4 w-4 text-ink-500 transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </summary>
                <div className="space-y-2 pb-4 text-[15px] text-ink-700">
                  {offer.note && <p>{offer.note}</p>}
                  <p>{cutoffRule(offer)}.</p>
                  {offer.member_extra_pct > 0 && <p>Signed-in members save an extra {Number(offer.member_extra_pct)}%.</p>}
                </div>
              </details>
            </section>

            {/* 1 Pick a day */}
            <section ref={(el) => void (steps.current[0] = el)} className="scroll-mt-6">
              <Step n={1}>Pick a day</Step>
              <div className="-mx-5 flex snap-x gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-5 pb-1" role="radiogroup" aria-label="Day">
                {offer.days.map((d) => {
                  const off = full(d);
                  const on = date === d.date;
                  const [wd, ...rest] = dayLabel(d.date).split(" ");
                  return (
                    <button
                      key={d.date}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={off}
                      onClick={() => {
                        setDate(d.date);
                        setError(null);
                      }}
                      className={`flex min-h-16 min-w-[5.5rem] shrink-0 snap-start flex-col items-center justify-center rounded-2xl px-3 py-2 ${press} ${
                        on ? "bg-ink-900 text-ink-50" : "bg-white text-ink-900 disabled:bg-ink-100 disabled:text-ink-500"
                      }`}
                    >
                      <span className="text-[13px]">{wd}</span>
                      <span className="text-lg font-bold leading-tight">{rest.join(" ")}</span>
                      {off && <span className="text-[13px]">Full</span>}
                    </button>
                  );
                })}
              </div>
              {day && <p className="mt-2 text-[13px] text-ink-500">{cutoffLabel(day.closes_at)}</p>}
            </section>

            {/* 2 Pick a time */}
            <section ref={(el) => void (steps.current[1] = el)} className="scroll-mt-6">
              <Step n={2}>Pick a time</Step>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Time">
                {(day ?? offer.days[0]).windows.map((w) => {
                  const on = win === w.window && !!day;
                  const off = !day || w.left === 0 || windowStarted((day ?? offer.days[0]).date, w.window);
                  return (
                    <button
                      key={w.window}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={off}
                      onClick={() => {
                        setWin(w.window);
                        setError(null);
                      }}
                      className={`min-h-16 rounded-2xl px-3 py-2 text-left ${press} ${
                        on ? "bg-ink-900 text-ink-50" : "bg-white text-ink-900 disabled:bg-ink-100 disabled:text-ink-500"
                      }`}
                    >
                      <span className="block text-base font-bold">
                        {mealName(w.window)} {shortWindow(w.window)}
                      </span>
                      {day && w.left === 0 ? (
                        <span className="block text-[13px]">Full</span>
                      ) : day && w.left !== null && w.left <= 10 ? (
                        <span className={`block text-[13px] ${on ? "" : "text-amber-700"}`}>{w.left} left</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              {!day && <p className="mt-2 text-[13px] text-ink-500">Pick a day first to see its times.</p>}
            </section>

            {/* 3 Choose your sets */}
            <section ref={(el) => void (steps.current[2] = el)} className="scroll-mt-6">
              <Step n={3}>Choose your {noun}s</Step>
              <ul className="space-y-4">
                {items.map((item, i) => {
                  const oi = offer.items.find((o) => o.menu_item_id === item.id)!;
                  const n = cart.lines.filter((l) => l.item.id === item.id).reduce((s, l) => s + l.quantity, 0);
                  const off = item.isAvailable === false;
                  const { name, pax } = splitPax(item.name);
                  return (
                    <li key={item.id} className="fade-up flex flex-col overflow-hidden rounded-[1.25rem] bg-white" style={{ animationDelay: `${i * 60}ms` }}>
                      <OfferPicture src={item.imageUrl ?? null} scrim="light" className="aspect-[4/3]" />
                      <div className="flex flex-1 flex-col p-4">
                        <p className="flex items-baseline gap-2">
                          <span className="min-w-0 truncate text-lg font-bold text-ink-900">{name}</span>
                          {pax && <span className="shrink-0 rounded-full bg-ink-100 px-2 py-0.5 text-[13px] font-medium text-ink-700">{pax}</span>}
                        </p>
                        {/* Always two lines tall, so every card lines up. */}
                        <div className="mt-1 min-h-[2.75rem]">
                          {item.description && (
                            <>
                              <p className="line-clamp-2 text-[15px] leading-[1.375rem] text-ink-600">{item.description}</p>
                              {item.description.length > 70 && (
                                <button type="button" onClick={() => setMore(item)} className="-my-2 py-2 text-[15px] font-semibold text-ink-900 underline decoration-ink-300 underline-offset-4">
                                  More
                                </button>
                              )}
                            </>
                          )}
                        </div>
                        {/* Price and pills beside the button; on a narrow phone the button goes under them. */}
                        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                          <OfferPrice item={oi} member={offer.is_member} size="text-[1.375rem]" className="min-w-[9.5rem] flex-1" />
                          {off ? (
                            <span className="ml-auto flex min-h-11 items-center rounded-full bg-ink-100 px-4 text-[15px] font-semibold text-ink-500">Sold out</span>
                          ) : n === 0 ? (
                            <button type="button" onClick={() => add(item)} aria-label={`Add ${item.name}`} className={`ml-auto min-h-11 min-w-[5.5rem] rounded-full bg-brand-600 px-5 text-base font-bold text-on ${press}`}>
                              Add
                            </button>
                          ) : (
                            <div className="ml-auto flex items-center gap-1 rounded-full bg-ink-100 p-1">
                              <button type="button" onClick={() => less(item.id)} aria-label={`One less ${item.name}`} className={`flex h-11 w-11 items-center justify-center rounded-full bg-white text-xl font-bold text-ink-900 ${press}`}>
                                −
                              </button>
                              <span className="w-7 text-center text-base font-bold tabular-nums" aria-live="polite">
                                {n}
                              </span>
                              <button type="button" onClick={() => add(item)} disabled={n >= 50} aria-label={`One more ${item.name}`} className={`flex h-11 w-11 items-center justify-center rounded-full bg-white text-xl font-bold text-ink-900 disabled:opacity-40 ${press}`}>
                                +
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </main>

        {/* What's in the order and the way on. */}
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_16px_-12px_rgb(0_0_0/0.18)]">
          {error && (
            <p role="alert" className="mb-2 text-[15px] font-semibold text-rose-700">
              {error}
            </p>
          )}
          <div className="flex items-center gap-4">
            <p className="min-w-0 flex-1">
              <span className="block truncate text-base font-bold tabular-nums text-ink-900">
                {count ? `${count} ${noun}${count > 1 ? "s" : ""} · ${rm(subtotal)}` : `No ${noun}s yet`}
              </span>
              {day && win && <span className="block truncate text-[13px] text-ink-500">{dayLabel(day.date)} · {mealName(win)} {shortWindow(win)}</span>}
            </p>
            <button type="button" onClick={next} className={primary}>
              Continue
            </button>
          </div>
        </div>

        <AnimatePresence>
          {sheetItem && <AddToCartSheet key="sheet" item={sheetItem} groupsByItem={groupsByItem} currency="MYR" packed onClose={() => setSheetItem(null)} />}
          {more && <MoreSheet key="more" item={more} onClose={() => setMore(null)} />}
          {checkout && date && win && (
            <Checkout
              key="checkout"
              offer={offer}
              menu={menu}
              outletId={outletId}
              outlet={outlet}
              member={member}
              date={date}
              win={win}
              ds={ds}
              setDs={setDs}
              contact={contact}
              setContact={setContact}
              reload={loadOffers}
              onClose={() => setCheckout(false)}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 className="mb-3 flex items-center gap-2.5 text-lg font-bold text-ink-900">
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink-900 text-[13px] font-bold text-ink-50" aria-hidden="true">
        {n}
      </span>
      {children}
    </h2>
  );
}

// A dish's full description.
function MoreSheet({ item, onClose }: { item: MenuItem; onClose: () => void }) {
  useSheet(onClose);
  const drag = useDragControls();
  return (
    <>
      <motion.div className="fixed inset-0 z-40 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="more-title"
        className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[80dvh] max-w-md overflow-y-auto rounded-t-sheet bg-white px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        {...sheetDrag(drag, onClose)}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 32, stiffness: 340 }}
      >
        <SheetGrip drag={drag} onClose={onClose} />
        <h2 id="more-title" className="text-lg font-bold text-ink-900">
          {item.name}
        </h2>
        <p className="mt-2 text-base text-ink-700">{item.description}</p>
        <button type="button" onClick={onClose} className={`mt-6 w-full ${primary}`}>
          Done
        </button>
      </motion.div>
    </>
  );
}

// The next screen: where it goes (or pickup), who it's for, the total, and Pay.
function Checkout({
  offer,
  menu,
  outletId,
  outlet,
  member,
  date,
  win,
  ds,
  setDs,
  contact,
  setContact,
  reload,
  onClose,
}: {
  offer: PreorderOffer;
  menu: GuestMenu;
  outletId: string;
  outlet: { name: string; lat: number; lng: number } | null;
  member: { name: string | null; phone: string | null } | null | undefined;
  date: string;
  win: string;
  ds: DeliveryState;
  setDs: (f: (d: DeliveryState) => DeliveryState) => void;
  contact: { phone: string; name: string; email: string };
  setContact: (f: (c: { phone: string; name: string; email: string }) => { phone: string; name: string; email: string }) => void;
  reload: () => void;
  onClose: () => void;
}) {
  useSheet(onClose); // the phone's back gesture returns to the sets
  const router = useRouter();
  const cart = useCart();
  const [supabase] = useState(() => createClient());
  const [mode, setMode] = useState<"delivery" | "pickup">("delivery");
  const [note, setNote] = useState("");
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef<string | null>(null); // reused on retry: a flaky network never doubles the order
  const leaving = useRef(false);

  const guest = member === null;
  const delivering = mode === "delivery";
  const fee = delivering ? Number(offer.delivery_fee) : 0;
  // BizEazy POS rounds the bill up to the outlet's step; SST (if any) is added at payment.
  const step = Math.round(Number(menu.tax.rounding_step ?? 0) * 100);
  const total = (() => {
    const s = Math.round((cart.totalPrice + fee) * 100);
    return (step > 0 ? Math.ceil(s / step) * step : s) / 100;
  })();

  // Emptied the order here: back to the sets.
  useEffect(() => {
    if (cart.totalItems === 0 && !leaving.current) onClose();
  }, [cart.totalItems, onClose]);

  async function place() {
    if (delivering) {
      if (ds.lat == null || ds.lng == null) return setError("Choose your delivery address.");
      if (ds.error) return setError(ds.error);
      if (!ds.name.trim() || !phoneOk(ds.phone)) return setError("Add a name and phone number for the rider.");
    } else if (!contact.name.trim() || !phoneOk(contact.phone)) return setError("Add your name and phone number for pickup.");
    setPlacing(true);
    setError(null);
    const payPhone = delivering ? ds.phone : contact.phone;
    const payName = delivering ? ds.name : contact.name;
    requestId.current ??= crypto.randomUUID();
    const { data, error } = await supabase.rpc("guest_place_order", {
      p_payload: {
        request_id: requestId.current,
        outlet_id: outletId,
        customer_name: payName.trim() || member?.name || undefined,
        ...(phoneOk(payPhone) && { customer_phone: payPhone.replace(/\D/g, "") }),
        ...(guest && { customer_email: contact.email.trim() || undefined }),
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
      reload(); // a window may have just filled, or the day closed
      return setError(plain(error.message)); // the database's own words ("Only 3 left for that time…")
    }
    requestId.current = null;
    const c = guest && phoneOk(payPhone) ? { mobile: payPhone.trim(), name: payName.trim() || undefined, email: contact.email.trim() || undefined } : null;
    if (c) saveContact(c);
    // Signed in without a name or phone on the account: keep the ones just typed, so the restaurant sees them too.
    if (member && (!member.name || !member.phone)) {
      const { data: u } = await supabase.auth.getUser();
      const fill = { ...(!member.name && { full_name: payName.trim() }), ...(!member.phone && { phone: payPhone.trim() }) };
      if (u.user) await supabase.from("members").update(fill).eq("id", u.user.id);
    }
    saveClaimToken(data.id, data.claim_token, `/order/p/${outletId}`);
    // Leaving for the status page or the bank: emptying the cart mustn't close this screen (that goes back in history).
    leaving.current = true;
    history.replaceState({ ...history.state, sheet: false }, ""); // closing this screen must not step back over the navigation
    if (data.status !== "awaiting_payment") {
      cart.clear();
      return router.replace(`/order/status/${data.id}?placed=1`);
    }
    const res = await safeFetch("/api/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: data.id, claim_token: data.claim_token, ...(c ?? {}) }),
    });
    const pay = await res.json().catch(() => ({}));
    cart.clear();
    if (pay.url) return window.location.assign(pay.url);
    router.replace(`/order/status/${data.id}`); // its Pay button retries
  }

  const input = "w-full rounded-xl bg-white px-4 py-3 text-base placeholder:text-ink-500";
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-title"
      className="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-ink-50"
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", damping: 34, stiffness: 320 }}
    >
      <div className="mx-auto max-w-md px-5 pb-[calc(8rem+env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onClose} aria-label="Back to your sets" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-ink-900 ${press}`}>
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 3 5 8l5 5" />
            </svg>
          </button>
          <h1 id="checkout-title" className="text-[1.625rem] font-bold leading-tight tracking-[-0.02em] text-ink-900">
            {delivering ? "Delivery details" : "Pickup details"}
          </h1>
        </div>

        <div className="mt-6 space-y-8">
          {/* The order */}
          <section className="rounded-[1.25rem] bg-white px-4">
            <p className="border-b border-ink-100 py-3 text-[15px] font-semibold text-ink-900">
              {delivering ? "Delivering" : "Pickup"} {dayLabel(date)}, {windowLabel(win)}
            </p>
            <ul className="divide-y divide-ink-100">
              {cart.lines.map((l) => (
                <li key={l.lineId} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold text-ink-900">{l.item.name}</p>
                    {l.selections.length > 0 && <p className="mt-0.5 text-[13px] text-ink-500">{pickSummary(l.selections)}</p>}
                    <p className="mt-1 text-[15px] tabular-nums text-ink-700">
                      {rm(cart.lineTotal(l.lineId))}
                      {(l.item.regularPrice ?? 0) > l.item.price && <Was className="ml-1.5">{rm(cart.lineTotal(l.lineId) + (l.item.regularPrice! - l.item.price) * l.quantity)}</Was>}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-full bg-ink-100 p-1">
                    <button type="button" onClick={() => cart.dec(l.lineId)} aria-label={`One less ${l.item.name}`} className={`flex h-11 w-11 items-center justify-center rounded-full bg-white text-xl font-bold text-ink-900 ${press}`}>
                      −
                    </button>
                    <span className="w-6 text-center text-base font-bold tabular-nums">{l.quantity}</span>
                    <button type="button" onClick={() => cart.inc(l.lineId)} disabled={l.quantity >= 50} aria-label={`One more ${l.item.name}`} className={`flex h-11 w-11 items-center justify-center rounded-full bg-white text-xl font-bold text-ink-900 disabled:opacity-40 ${press}`}>
                      +
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="space-y-1 border-t border-ink-100 py-3 text-[15px] text-ink-700">
              {delivering && (
                <p className="flex justify-between">
                  <span>Delivery fee</span>
                  <span className="tabular-nums">{fee === 0 ? "Free" : rm(fee)}</span>
                </p>
              )}
              <p className="flex items-baseline justify-between">
                <span>Total</span>
                <span className="flex items-baseline gap-2">
                  {cart.saved > 0 && <Was>{rm(cart.totalPrice + cart.saved + fee)}</Was>}
                  <span className="text-[1.375rem] font-bold tabular-nums text-ink-900">{rm(total)}</span>
                </span>
              </p>
              {menu.tax.sst_enabled && <p className="text-[13px] text-ink-500">SST is added at payment.</p>}
            </div>
          </section>

          {/* Where it goes */}
          <section>
            {offer.allow_pickup && (
              <div className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-ink-100 p-1" role="radiogroup" aria-label="Delivery or pickup">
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
                    className={`min-h-11 rounded-full text-[15px] font-bold transition ${mode === m ? "bg-white text-ink-900" : "text-ink-600"}`}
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
            {!delivering && (
              <div className="space-y-2">
                <h2 className="text-lg font-bold text-ink-900">Your details</h2>
                <input value={contact.name} onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))} maxLength={60} autoComplete="name" required placeholder="Name" aria-label="Name" className={input} />
                <input value={contact.phone} onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))} type="tel" inputMode="tel" autoComplete="tel" required placeholder="Phone number" aria-label="Phone number" className={input} />
                {guest && <input value={contact.email} onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))} type="email" autoComplete="email" placeholder="Email (optional)" aria-label="Email (optional)" className={input} />}
              </div>
            )}
          </section>

          <label className="block">
            <span className="mb-2 block text-[15px] font-semibold text-ink-900">Note for the kitchen (optional)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} rows={2} className="w-full resize-none rounded-2xl bg-white px-4 py-3 text-base" />
          </label>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_16px_-12px_rgb(0_0_0/0.18)]">
        {error && (
          <p role="alert" className="mb-2 text-[15px] font-semibold text-rose-700">
            {error}
          </p>
        )}
        <button type="button" onClick={place} disabled={placing} className={`w-full ${primary}`}>
          {placing ? "Opening payment…" : `Pay ${rm(total)} and pre-order`}
        </button>
      </div>
    </motion.div>
  );
}
