"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useKept } from "@/lib/kept";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { currencySymbol } from "@/lib/format";
import { billClaims, loadContact, phoneOk, saveBillClaims, saveContact, tableOrders, type BillShare, type TableBill } from "@/lib/guest-order";
import { useCart } from "./cart-context";

const sym = currencySymbol("MYR");
const money = (n: number) => `${sym}${Number(n).toFixed(2)}`;
// Money is worked in whole sen: 45.10 * 100 is 4510.000000000001 in floating point.

// The table's open bill. Everyone at the table sees everyone's orders. A diner pays
// their own order (signed out: with name and phone, points collected by signing in
// within 12 hours), or, signed in and while nobody has paid anything, the whole table.
// The server sets the amount; this only shows it. Every phone refreshes.
export default function BillSplit({ token, canPay }: { token: string; canPay: boolean }) {
  const cart = useCart();
  const [supabase] = useState(() => createClient());
  const [bill, setBill] = useKept<TableBill | null>(`bill:${token}`, null);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useKept<boolean | null>("signedIn", null);
  const [paying, setPaying] = useState(false);
  // "Pay for everyone" asks first: whose orders this pays for.
  const [confirmAll, setConfirmAll] = useState(false);
  const claimed = useRef(false);
  const signedOut = useRef(false);
  // Signed out "Pay my order": who is paying (Billplz needs it), filled from last time.
  const [guestForm, setGuestForm] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", email: "" });
  const [earned, setEarned] = useState(0);
  const [arrival, setArrival] = useState<"paid" | "unpaid" | null>(null);
  // Paid after the bill was already settled at the counter: the restaurant refunds it.
  const [refund, setRefund] = useState<string | null>(null);
  // This phone's own payment in progress (left the bank page open, closed it, went back).
  const mineKey = `bw_bill_pay:${token}`;
  const [mine, setMine] = useState<string | null>(null);
  const remember = (id: string | null) => {
    setMine(id);
    try {
      if (id) localStorage.setItem(mineKey, id);
      else localStorage.removeItem(mineKey);
    } catch {}
  };

  // Signed out, the bill can't tell which dishes are this phone's: guest_bill_mine
  // works it out from this phone's orders (their claim tokens) and sets my_due.
  const guestOrders = useCallback(() => tableOrders(token).map((o) => ({ id: o.id, claim_token: o.claimToken })), [token]);
  const load = useCallback(async () => {
    const orders = signedOut.current ? guestOrders() : [];
    const [{ data, error }, mine] = await Promise.all([
      supabase.rpc("guest_table_bill", { p_token: token }),
      orders.length ? supabase.rpc("guest_bill_mine", { p_token: token, p_orders: orders }) : null,
    ]);
    if (error) return setError(error.message);
    let b = data as TableBill;
    const m = mine?.data as { open?: boolean; items: string[]; my_due: number; my_food: number; online_pay_min: number | null } | null | undefined;
    if (b.open && m?.open) {
      const ids = new Set(m.items);
      b = { ...b, items: b.items.map((i) => ({ ...i, mine: i.mine || ids.has(i.id) })), my_due: m.my_due, my_food: m.my_food, online_pay_min: m.online_pay_min ?? b.online_pay_min };
    }
    setBill(b);
  }, [supabase, token, guestOrders]);

  useEffect(() => {
    load();
    supabase
      .from("members")
      .select("id")
      .maybeSingle()
      .then(({ data }) => {
        setSignedIn(!!data);
        if (!data) {
          signedOut.current = true;
          load();
        }
      });
    const c = loadContact();
    if (c) setForm({ name: c.name ?? "", phone: c.mobile, email: c.email ?? "" });
    const qs = new URLSearchParams(window.location.search);
    const q = qs.get("paid");
    const r = qs.get("refund");
    if (r && /^[0-9a-f-]{36}$/i.test(r)) setRefund(r);
    try {
      // Back from the bank either way: that payment is settled or cancelled.
      if (q) localStorage.removeItem(`bw_bill_pay:${token}`);
      else setMine(localStorage.getItem(`bw_bill_pay:${token}`));
    } catch {}
    if (q) {
      setArrival(q === "1" ? "paid" : "unpaid");
      history.replaceState(history.state, "", window.location.pathname);
    }
    const t = window.setInterval(load, 5000);
    const onShow = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [supabase, load, token]);

  // Signed in: payments this phone made signed out in the last 12 hours collect their
  // points (one not finished yet is kept for next time). Then every round this phone ordered here (drinks first, food later, maybe before
  // signing in) becomes this member's, so "Pay my order" covers all of them. One at a time;
  // an order already claimed just says so, and the rest still go.
  useEffect(() => {
    if (signedIn !== true || claimed.current) return;
    claimed.current = true;
    (async () => {
      let points = 0;
      const keep = [];
      for (const c of billClaims()) {
        const { data, error } = await supabase.rpc("claim_bill_payment", { p_id: c.id, p_claim_token: c.claim });
        if (!error) points += Number((data as { points?: number } | null)?.points ?? 0);
        else if (/isn't finished yet/.test(error.message)) keep.push(c);
      }
      saveBillClaims(keep);
      if (points > 0) setEarned(points);
      for (const o of tableOrders(token)) await supabase.rpc("claim_guest_order", { p_id: o.id, p_claim_token: o.claimToken });
      load();
    })();
  }, [signedIn, supabase, token, load]);

  if (!bill) {
    return (
      <Shell title="Bill">
        {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : <div className="h-64 animate-pulse rounded-3xl bg-white" />}
      </Shell>
    );
  }
  if (refund) {
    return (
      <Shell title={`Table ${bill.table}`}>
        <div className="rounded-3xl bg-white p-6 text-center">
          <h2 className="text-xl font-semibold text-ink-900">This bill was already paid</h2>
          <p className="mt-2 text-sm text-ink-500">It was paid at the counter before your payment came through. The restaurant will refund you.</p>
          <Link href={`/refund/${refund}`} className="mt-4 inline-flex h-12 items-center rounded-full bg-brand-600 px-6 text-sm font-bold text-on transition active:scale-95">
            Tell us where to send it
          </Link>
        </div>
      </Shell>
    );
  }
  if (!bill.open) {
    return (
      <Shell title={`Table ${bill.table}`}>
        <div className="rounded-3xl bg-white p-6 text-center">
          <h2 className="text-xl font-semibold text-ink-900">{arrival === "paid" ? "All paid. Thank you!" : "No open bill at this table"}</h2>
          <p className="mt-2 text-sm text-ink-500">
            {arrival === "paid" ? "Your payment closed the bill. Enjoy the rest of your day." : "Once you've ordered, your bill shows up here."}
          </p>
          {arrival === "paid" && signedIn === false && (
            <div className="mt-4">
              <GuestPaid token={token} />
            </div>
          )}
          {earned > 0 && (
            <div className="mt-4">
              <Earned n={earned} />
            </div>
          )}
          {arrival !== "paid" && (
            // Something already in the cart: open it, rather than starting over.
            <Link
              href={`/order/t/${token}/menu${cart.totalItems ? "?cart=1" : ""}`}
              className="mt-4 inline-flex h-11 items-center rounded-full bg-brand-600 px-6 text-sm font-bold text-on transition active:scale-95"
            >
              {cart.totalItems ? `Review your order (${cart.totalItems})` : "Start order"}
            </Link>
          )}
        </div>
      </Shell>
    );
  }

  // Parts of a set sit under their line, as in the POS.
  const ids = new Set(bill.items.map((i) => i.id));
  const lines = bill.items
    .filter((i) => !i.parent_id || !ids.has(i.parent_id))
    .map((item) => ({ item, parts: bill.items.filter((c) => c.parent_id === item.id) }));
  // "Your order" first, then each person in the order they appear, "Table" (staff-added) last.
  const mineLines = lines.filter((l) => l.item.mine);
  const groups: { who: string; lines: typeof lines }[] = [];
  for (const l of lines.filter((l) => !l.item.mine)) {
    const who = l.item.who || "Table";
    (groups.find((g) => g.who === who) ?? groups[groups.push({ who, lines: [] }) - 1]).lines.push(l);
  }
  groups.sort((a, b) => Number(a.who === "Table") - Number(b.who === "Table"));
  // Online payment starts at the branch's minimum of food (menu prices, before service charge).
  const min = bill.online_pay_min ?? null;
  const myFood = Number(bill.my_food ?? 0);
  const canPayMine = bill.my_due > 0 && (min === null || myFood >= min);
  const canPayAll = bill.can_pay_all && (min === null || bill.subtotal >= min);
  // Whose orders "Pay for everyone" covers, by name, with their dishes.
  const unpaid = lines.filter((l) => !l.item.paid);
  const people: { who: string; dishes: string[] }[] = [];
  for (const { item } of unpaid) {
    const who = item.mine ? "You" : item.who || "Table";
    (people.find((p) => p.who === who) ?? people[people.push({ who, dishes: [] }) - 1]).dishes.push(`${item.quantity} × ${item.name}`);
  }
  people.sort((a, b) => Number(b.who === "You") - Number(a.who === "You"));
  // "your order and Aisyah's, Guest 4F2A's and the table's orders"
  const list = (w: string[]) => (w.length > 1 ? `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}` : w[0] ?? "");
  const others = people.filter((p) => p.who !== "You").map((p) => (p.who === "Table" ? "the table's" : `${p.who}'s`));
  const mineToo = people.some((p) => p.who === "You");
  const whoseText = others.length === 0 ? "your order" : `${mineToo ? "your order and " : ""}${list(others)} orders`;
  const pct = bill.total > 0 ? Math.min(100, ((bill.paid + (bill.paid_at_counter ?? 0)) / bill.total) * 100) : 0;

  // Signed out "Pay my order": the server checks the details and the food minimum.
  async function guestPay() {
    const name = form.name.trim();
    const phone = form.phone.trim();
    const email = form.email.trim();
    if (!name) return setError("Add your name to pay online.");
    if (!phoneOk(phone)) return setError("Add your phone number to pay online.");
    setPaying(true);
    setError(null);
    const { data, error } = await supabase.rpc("guest_bill_pay_start", {
      p_token: token,
      p_orders: guestOrders(),
      p_contact: { name, phone, ...(email ? { email } : {}) },
    });
    if (error) {
      setPaying(false);
      setError(error.message);
      return load();
    }
    saveContact({ mobile: phone, name, email: email || undefined });
    const { id, claim_token } = data as { id: string; claim_token: string };
    saveBillClaims([...billClaims().filter((c) => c.id !== id), { id, claim: claim_token, at: Date.now() }]);
    remember(id);
    await open(id);
  }

  async function pay(share: BillShare) {
    setPaying(true);
    setError(null);
    const { data, error } = await supabase.rpc("wallet_bill_pay_start", { p_token: token, p_share: share });
    if (error) {
      setPaying(false);
      setConfirmAll(false); // back to the buttons, with the server's reason above them
      setError(error.message);
      return load();
    }
    remember((data as { id: string }).id);
    await open((data as { id: string }).id);
  }

  // Open (or reopen) the bank page for a payment, or cancel it.
  async function open(id: string, cancel = false) {
    setPaying(true);
    setError(null);
    const res = await fetch("/api/pay/bill", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // A guest's payment is theirs by its claim token.
      body: JSON.stringify({ payment_id: id, token, cancel, claim_token: billClaims().find((c) => c.id === id)?.claim }),
    });
    const body = await res.json().catch(() => ({}));
    if (body.url) return window.location.assign(body.url);
    setPaying(false);
    if (body.paid !== undefined || body.gone) {
      remember(null);
      if (body.paid) setArrival("paid");
      load();
    } else setError(body.error ?? "Couldn't open payment. Please try again.");
  }

  return (
    <Shell title={`Table ${bill.table}`}>
      <AnimatePresence>
        {arrival && !(arrival === "paid" && signedIn === false) && (
          <motion.p
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="status"
            className={`mb-4 rounded-2xl px-4 py-3 text-sm font-semibold ${
              arrival === "paid" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
            }`}
          >
            {arrival === "paid"
              ? "Payment received. Points for your share are in your account."
              : "The payment wasn't completed. Nothing was charged."}
          </motion.p>
        )}
      </AnimatePresence>
      {arrival === "paid" && signedIn === false && (
        <div className="mb-4">
          <GuestPaid token={token} />
        </div>
      )}
      {earned > 0 && (
        <div className="mb-4">
          <Earned n={earned} />
        </div>
      )}

      {/* What's left */}
      <section className="rounded-3xl bg-white p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-500">Left to pay</p>
        <p className="mt-1 text-4xl font-semibold tabular-nums tracking-[-0.03em] text-ink-900">{money(bill.remaining)}</p>
        <p className="mt-1 text-sm text-ink-500">
          of {money(bill.total)}
          {bill.paid > 0 && ` · ${money(bill.paid)} paid in the app`}
        </p>
        {(bill.paid_at_counter ?? 0) > 0 && <p className="mt-0.5 text-sm text-ink-500">Paid at counter {money(bill.paid_at_counter!)}</p>}
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
          <motion.div className="h-full rounded-full bg-marple" initial={false} animate={{ width: `${pct}%` }} transition={{ duration: 0.4 }} />
        </div>
        {bill.held > 0 &&
          (mine && canPay ? (
            <div className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-semibold">You started paying but didn&apos;t finish.</p>
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={paying} onClick={() => open(mine)} className="h-10 rounded-full bg-brand-600 px-4 font-bold text-on transition active:scale-95 disabled:opacity-50">
                  Continue paying
                </button>
                <button type="button" disabled={paying} onClick={() => open(mine, true)} className="h-10 rounded-full bg-white px-4 font-semibold text-ink-700 ring-1 ring-inset ring-ink-200 transition active:scale-95 disabled:opacity-50">
                  Cancel it
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs font-semibold text-amber-700">Someone is paying {money(bill.held)} right now…</p>
          ))}
        {bill.payments.length > 0 && (
          <ul className="mt-4 space-y-1.5 border-t border-ink-100 pt-3 text-sm">
            {bill.payments.map((p, i) => (
              <li key={i} className="flex justify-between text-ink-600">
                <span>
                  {p.booking
                    ? "Booking deposit"
                    : `${p.mine ? "You" : "Someone"} paid ${p.share?.mode === "equal" ? `1 of ${p.share.of} shares` : p.share?.mode === "items" ? "their items" : p.share?.mode === "mine" ? "their order" : p.share?.mode === "all" ? "the whole bill" : "the rest"}`}
                </span>
                <span className="tabular-nums">{money(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Who ordered what: mine first */}
      {[{ who: "Your order", lines: mineLines }, ...groups]
        .filter((g) => g.lines.length > 0)
        .map((g) => (
          <section key={g.who} className="mt-4">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-[0.14em] text-ink-500">{g.who}</h2>
            <ul className="mt-2 divide-y divide-ink-100 overflow-hidden rounded-3xl bg-white">
              {g.lines.map(({ item: i, parts }) => (
                <li key={i.id} className={`flex items-start justify-between gap-3 px-4 py-3.5 ${i.paid ? "opacity-60" : ""}`}>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink-900">
                      {i.quantity} × {i.name}
                    </span>
                    {i.options && <span className="block truncate text-xs text-ink-500">{i.options}</span>}
                    {parts.map((c) => (
                      <span key={c.id} className="mt-1 block pl-3 text-xs text-ink-600">
                        {c.quantity} × {c.name}
                        {c.options ? ` · ${c.options}` : ""}
                      </span>
                    ))}
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-ink-700">{i.paid ? "Paid" : money(i.line_total)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}

      {/* The whole bill */}
      <section className="mt-4 space-y-1 rounded-3xl bg-white px-5 py-4 text-sm text-ink-500">
        <Row label="Subtotal" n={bill.subtotal} />
        {bill.discount > 0 && <Row label="Discount" n={-bill.discount} />}
        {bill.service_charge > 0 && <Row label="Service charge" n={bill.service_charge} />}
        {bill.sst > 0 && <Row label="SST" n={bill.sst} />}
        {bill.rounding !== 0 && <Row label="Rounding" n={bill.rounding} />}
        <div className="flex justify-between pt-1 font-bold text-ink-900">
          <span>Total</span>
          <span className="tabular-nums">{money(bill.total)}</span>
        </div>
      </section>

      {error && !guestForm && <p role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      {/* Pay, within thumb reach. Sticky, not fixed: it floats above the tab bar (clear of the
          raised cart button) while the bill scrolls, and settles under the totals at the end, so
          however many buttons it holds it never covers the last lines of the bill. */}
      {bill.remaining > 0 && (
        <div className="sticky bottom-[calc(6.25rem+max(0.75rem,env(safe-area-inset-bottom)))] z-30 mt-4 space-y-2">
          {!canPay ? (
            <p className="rounded-full bg-white py-4 text-center text-sm font-semibold text-ink-700 shadow-lg">
              Please pay at the counter. Tap Get the bill on the table page.
            </p>
          ) : signedIn === false && guestForm ? (
            <form
              aria-label="Pay my order"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                guestPay();
              }}
              className="space-y-2 rounded-3xl bg-white p-4 shadow-lg"
            >
              <p className="text-base font-bold text-ink-900">Who&apos;s paying?</p>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                maxLength={60}
                autoComplete="name"
                required
                placeholder="Name"
                aria-label="Name"
                className="w-full rounded-xl bg-ink-50 px-4 py-3 text-base placeholder:text-ink-500"
              />
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                maxLength={20}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="Phone number"
                aria-label="Phone number"
                className="w-full rounded-xl bg-ink-50 px-4 py-3 text-base placeholder:text-ink-500"
              />
              <input
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                maxLength={120}
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="Email for the receipt (optional)"
                aria-label="Email (optional)"
                className="w-full rounded-xl bg-ink-50 px-4 py-3 text-base placeholder:text-ink-500"
              />
              {error && <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setGuestForm(false);
                    setError(null);
                  }}
                  disabled={paying}
                  className="h-12 flex-1 rounded-full bg-white text-sm font-semibold text-ink-700 ring-1 ring-inset ring-ink-200 transition active:scale-95 disabled:opacity-50"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={paying}
                  className="h-12 flex-[2] rounded-full bg-brand-600 text-sm font-bold text-on transition hover:brightness-95 active:scale-95 disabled:opacity-50"
                >
                  {paying ? "Opening payment…" : `Pay ${money(bill.my_due)}`}
                </button>
              </div>
            </form>
          ) : confirmAll ? (
            <div role="dialog" aria-label="Pay for everyone" className="rounded-3xl bg-white p-4 shadow-lg">
              <p className="text-base font-bold text-ink-900">You&apos;re paying for {whoseText}</p>
              <ul className="mt-2 max-h-48 space-y-2 overflow-y-auto text-sm">
                {people.map((p) => (
                  <li key={p.who}>
                    <span className="font-semibold text-ink-800">{p.who === "You" ? "Your order" : p.who}</span>
                    <span className="block text-ink-500">{p.dishes.join(", ")}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmAll(false)}
                  disabled={paying}
                  className="h-12 flex-1 rounded-full bg-white text-sm font-semibold text-ink-700 ring-1 ring-inset ring-ink-200 transition active:scale-95 disabled:opacity-50"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => pay({ mode: "all" })}
                  disabled={paying}
                  className="h-12 flex-[2] rounded-full bg-brand-600 text-sm font-bold text-on transition hover:brightness-95 active:scale-95 disabled:opacity-50"
                >
                  {paying ? "Opening payment…" : `Pay ${money(bill.remaining)}`}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* One payment for the whole table leads: one gateway fee instead of one per diner. */}
              {signedIn === false ? (
                <Link
                  href={`/login?redirect=${encodeURIComponent(`/order/t/${token}/bill`)}`}
                  className={`flex min-h-14 w-full items-center justify-center rounded-full px-4 text-center text-base font-bold shadow-lg transition active:scale-[0.97] ${
                    canPayMine ? "bg-white text-ink-800 ring-1 ring-inset ring-ink-200" : "bg-brand-600 text-on hover:brightness-95"
                  }`}
                >
                  Sign in to pay for the whole table
                </Link>
              ) : canPayAll && (
                <button
                  type="button"
                  onClick={() => setConfirmAll(true)}
                  disabled={paying || signedIn === null}
                  className="h-14 w-full rounded-full bg-brand-600 text-base font-bold text-on shadow-lg transition hover:brightness-95 active:scale-[0.97] disabled:opacity-50"
                >
                  {paying ? "Opening payment…" : `Pay for everyone · ${money(bill.remaining)}`}
                </button>
              )}
              {bill.my_due > 0 && !canPayMine && min !== null && (
                <p className="rounded-2xl bg-white px-4 py-3 text-center text-sm font-semibold text-ink-700 shadow-lg">
                  Add {money(Math.max(0, min - myFood))} more to pay online, or pay at the counter.
                </p>
              )}
              {canPayMine && (
                <button
                  type="button"
                  onClick={() => (signedIn === false ? setGuestForm(true) : pay({ mode: "mine" }))}
                  disabled={paying || signedIn === null}
                  className={`h-14 w-full rounded-full text-base font-bold shadow-lg transition active:scale-[0.97] disabled:opacity-50 ${
                    // Signed out, this is the one payment they can make here, so it leads.
                    canPayAll && signedIn !== false ? "bg-white text-ink-800 ring-1 ring-inset ring-ink-200" : "bg-brand-600 text-on hover:brightness-95"
                  }`}
                >
                  {paying ? "Opening payment…" : `Pay my order · ${money(bill.my_due)}`}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </Shell>
  );
}

function GuestPaid({ token }: { token: string }) {
  return (
    <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-left text-sm text-emerald-800">
      <p>
        Paid ✓. Sign in or create an account in the next 12 hours to collect your points for this payment. Next time, checkout is faster because your details
        fill in.
      </p>
      <Link href={`/login?redirect=${encodeURIComponent(`/order/t/${token}/bill`)}`} className="mt-2 inline-flex h-10 items-center rounded-full bg-brand-600 px-4 font-bold text-on transition active:scale-95">
        Sign in to collect points
      </Link>
    </div>
  );
}

function Earned({ n }: { n: number }) {
  return (
    <p role="status" className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
      You earned {n} points
    </p>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-ink-50">
      <div className="mx-auto max-w-md px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="mb-5 flex h-11 items-center">
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-ink-900">
            {title} · <span className="text-ink-500">Bill</span>
          </h1>
        </div>
        {children}
      </div>
    </main>
  );
}

function Row({ label, n }: { label: string; n: number }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span className="tabular-nums">{money(n)}</span>
    </div>
  );
}
