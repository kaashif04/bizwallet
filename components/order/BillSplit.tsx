"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useKept } from "@/lib/kept";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { plain, safeFetch, billClaims, collectClaims, loadContact, phoneOk, saveBillClaims, saveContact, tableOrders, type TableBill } from "@/lib/guest-order";
import { claims, freed, loadTableBill, payAction, payPlan, pointsFor, pointsRate, rm, rmShort, sameAmount, unpaidPeople, type PayMode } from "@/lib/table-bill";
import { useCart } from "./cart-context";
import { MascotClip } from "@/components/MascotClip";
import PaySheet, { type Payer } from "./PaySheet";

const KEEP = "Sign in within 12 hours to keep your points.";

// The table's open bill. Everyone at the table sees everyone's orders. While nobody has
// paid anything, one person can pay for the whole table, signed in or as a guest; or a
// diner pays their own order. Signed out, points are collected by signing in within 12
// hours. The server sets the amount; this only shows it. Every phone refreshes.
export default function BillSplit({ token, canPay }: { token: string; canPay: boolean }) {
  const cart = useCart();
  const [supabase] = useState(() => createClient());
  const [bill, setBill] = useKept<TableBill | null>(`bill:${token}`, null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState<string | null>(null); // the last refresh failed; gone with the next good one
  const [signedIn, setSignedIn] = useKept<boolean | null>("signedIn", null);
  // Known whose dishes are whose, so the pay buttons don't change under a finger.
  const [settled, setSettled] = useKept(`bill:${token}:settled`, false);
  // busy: from the tap on Pay until the bank page opens or it fails. A ref, so a second tap
  // in the same frame and a refresh already on its way both see it.
  const busy = useRef(false);
  const [paying, setPaying] = useState(false);
  const [sheet, setSheet] = useState<PayMode | null>(null);
  // ?pay=all|mine: back from signing in, or from another page's pay button.
  const [want, setWant] = useState<PayMode | null>(null);
  const claimed = useRef(false);
  const signedOut = useRef(false);
  // Who is paying (Billplz needs it), filled from last time.
  const [payer, setPayer] = useState<Payer>({ name: "", phone: "", email: "" });
  const [rate, setRate] = useState<number | null>(null);
  const [earned, setEarned] = useState(0);
  const [arrival, setArrival] = useState<"paid" | "unpaid" | "other" | null>(null); // other: someone else's payment went through
  // Paid after the bill was already settled at the counter: the restaurant refunds it.
  const [refund, setRefund] = useState<string | null>(null);
  // This phone's own payment in progress (left the bank page open, closed it, went back).
  const mineKey = `bw_bill_pay:${token}`;
  const [mine, setMine] = useState<string | null>(null);
  // When someone else's unfinished payment can be taken over. The 5-second refresh redraws the page past it.
  const [takeAt, setTakeAt] = useState<number | null>(null);
  const remember = (id: string | null) => {
    setMine(id);
    try {
      if (id) localStorage.setItem(mineKey, id);
      else localStorage.removeItem(mineKey);
    } catch {}
  };

  const load = useCallback(async () => {
    if (busy.current) return;
    const { bill, error } = await loadTableBill(supabase, token, tableOrders(token), signedOut.current);
    // Paying started meanwhile: this phone's own hold would close the sheet, and closing it
    // goes back in history, which cancels the trip to the bank.
    if (busy.current) return;
    if (bill) setBill(bill);
    setStale(bill ? null : plain(error ?? "Couldn't load the bill."));
  }, [supabase, token, setBill]);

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
          load().then(() => setSettled(true));
          pointsRate(supabase, token).then(setRate);
        }
      });
    const c = loadContact();
    if (c) setPayer({ name: c.name ?? "", phone: c.mobile, email: c.email ?? "" });
    const qs = new URLSearchParams(window.location.search);
    const q = qs.get("paid");
    const r = qs.get("refund");
    const p = qs.get("pay");
    if (r && /^[0-9a-f-]{36}$/i.test(r)) setRefund(r);
    if (p === "all" || p === "mine") setWant(p);
    try {
      // Back from the bank either way: that payment is settled or cancelled.
      if (q) localStorage.removeItem(`bw_bill_pay:${token}`);
      else setMine(localStorage.getItem(`bw_bill_pay:${token}`));
    } catch {}
    if (q) setArrival(q === "1" ? "paid" : "unpaid");
    // null, not history.state: Next's router then takes the clean address too.
    if (q || p) history.replaceState(null, "", window.location.pathname);
    const t = window.setInterval(load, 5000);
    const onShow = () => document.visibilityState === "visible" && load();
    // Back from the bank page to this very page, kept as it was: "Opening payment…" and all.
    const onBack = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      busy.current = false;
      setPaying(false);
      setSheet(null);
      load();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onBack);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onBack);
    };
  }, [supabase, load, token, setSignedIn, setSettled]);

  // Signed in: payments this phone made signed out in the last 12 hours collect their
  // points, and every round this phone ordered here (drinks first, food later, maybe before
  // signing in) becomes this member's, so "Pay my order" covers all of them.
  useEffect(() => {
    if (signedIn !== true || claimed.current) return;
    claimed.current = true;
    collectClaims(supabase, token)
      .catch(() => 0)
      .then(async (points) => {
        if (points > 0) setEarned(points);
        await load();
        setSettled(true);
      });
  }, [signedIn, supabase, token, load, setSettled]);

  const plan = bill?.open ? payPlan(bill, canPay) : null;
  const amountOf = (mode: PayMode | null) => (mode === null || !plan ? null : mode === "all" ? plan.all : plan.mine);
  const amount = amountOf(sheet);

  // Open what the address asked for, once it's known who this is and what they can pay.
  // Only ever the sheet: a payment starts with a tap. No longer possible: the page says why.
  useEffect(() => {
    if (!want || !settled || signedIn === null || !plan) return;
    setWant(null);
    // One person's whole table has no separate "my order".
    const mode = want === "mine" && plan.mine === null && plan.solo ? "all" : want;
    if (amountOf(mode) !== null) setSheet(mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, settled, signedIn, bill]);

  // Another phone paid, or is paying: the open sheet has nothing left to pay.
  useEffect(() => {
    if (sheet && amount === null && !busy.current) setSheet(null);
  }, [sheet, amount]);

  // Someone is at the bank page: when can another phone take over, and is it still this phone's own payment?
  const held = plan?.state === "held";
  useEffect(() => {
    if (!held || !canPay) return setTakeAt(null);
    let live = true;
    safeFetch(`/api/pay/bill/takeover?token=${encodeURIComponent(token)}${mine ? `&mine=${mine}` : ""}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => {
        if (!live || !b) return;
        setTakeAt(Date.now() + b.wait);
        if (mine && !b.mine) remember(null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held, canPay, token, mine]);

  const signIn = `/login?redirect=${encodeURIComponent(`/order/t/${token}/bill`)}`;
  if (!bill) {
    return (
      <Shell title="Bill">
        {stale ? <p role="alert" className="text-sm text-rose-700">{stale}</p> : <div className="h-64 animate-pulse rounded-3xl bg-white" />}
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
          <h2 className="text-xl font-semibold text-ink-900">{arrival === "paid" ? "All paid. Thank you!" : arrival === "other" ? "This bill is paid" : "No open bill at this table"}</h2>
          {arrival !== "paid" && arrival !== "other" && <p className="mt-2 text-sm text-ink-500">Once you&apos;ve ordered, your bill shows up here.</p>}
          {arrival === "paid" && signedIn === false && (
            <>
              <p className="mt-2 text-sm text-ink-500">{KEEP}</p>
              <Link href={signIn} className="mt-4 inline-flex h-12 items-center rounded-full bg-brand-600 px-8 text-sm font-bold text-on transition active:scale-95">
                Sign in
              </Link>
            </>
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
              className="mt-4 inline-flex h-12 items-center rounded-full bg-brand-600 px-6 text-sm font-bold text-on transition active:scale-95"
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
  const people = unpaidPeople(bill);
  const named = people.filter((p) => p !== "Table").length;
  const min = Number(bill.online_pay_min ?? 0);
  const pct = bill.total > 0 ? Math.min(100, ((bill.paid + (bill.paid_at_counter ?? 0)) / bill.total) * 100) : 0;
  // A payment this phone started and left. canPay: with paying switched off the server refuses it too.
  const unfinished = plan!.state === "held" && mine && canPay ? mine : null;

  // Only when it would leave this phone something to pay.
  const canTake = held && canPay && takeAt !== null && Date.now() >= takeAt && payAction(payPlan(freed(bill), canPay)) !== null;

  function choose(mode: PayMode) {
    setError(null);
    setArrival(null);
    // Signed in, one amount and nobody else's food in it: nothing to ask.
    if (signedIn && (mode === "mine" || plan!.solo)) pay(mode);
    else setSheet(mode);
  }

  // Start the payment (the server sets the amount and checks the rules), then open the bank page.
  async function pay(mode: PayMode) {
    const shown = amountOf(mode);
    if (busy.current || shown === null) return;
    const contact = { name: payer.name.trim(), phone: payer.phone.trim(), email: payer.email.trim() };
    if (!signedIn) {
      const wrong = !contact.name
        ? ["Add your name.", "payer-name"]
        : !phoneOk(contact.phone)
          ? ["Add your phone number.", "payer-phone"]
          : contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)
            ? ["Check your email address.", "payer-email"]
            : null;
      if (wrong) {
        document.getElementById(wrong[1])?.focus();
        return setError(wrong[0]);
      }
    }
    busy.current = true;
    setPaying(true);
    setError(null);
    const { data, error } = signedIn
      ? await supabase.rpc("wallet_bill_pay_start", { p_token: token, p_share: { mode } })
      : await supabase.rpc("guest_bill_pay_start", {
          p_token: token,
          p_orders: mode === "all" ? [] : claims(tableOrders(token)),
          p_contact: { name: contact.name, phone: contact.phone, ...(contact.email && { email: contact.email }) },
          p_mode: mode,
        });
    if (error) return stop(plain(error.message));
    const started = data as { id: string; amount?: number; claim_token?: string };
    if (!signedIn) {
      saveContact({ mobile: contact.phone, name: contact.name, email: contact.email || undefined });
      saveBillClaims([...billClaims().filter((c) => c.id !== started.id), { id: started.id, claim: started.claim_token!, at: Date.now() }]);
    }
    remember(started.id);
    // Someone ordered more since the last refresh: nobody pays an amount they didn't see.
    if (started.amount != null && !sameAmount(started.amount, shown)) {
      await bank(started.id, true);
      return setError(`The bill is now ${rm(started.amount)}. Tap Pay to go ahead.`);
    }
    await bank(started.id);
  }

  function stop(message: string | null) {
    busy.current = false;
    setPaying(false);
    setError(message);
    return load();
  }

  // Open (or reopen) the bank page for a payment, or cancel it.
  async function bank(id: string, cancel = false) {
    busy.current = true;
    setPaying(true);
    setError(null);
    const res = await safeFetch("/api/pay/bill", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // A guest's payment is theirs by its claim token.
      body: JSON.stringify({ payment_id: id, token, cancel, claim_token: billClaims().find((c) => c.id === id)?.claim }),
    });
    const body = await res.json().catch(() => ({}));
    if (body.url) return window.location.assign(body.url);
    if (body.paid !== undefined || body.gone) {
      remember(null);
      if (body.paid) setArrival("paid");
      return stop(null);
    }
    return stop(body.error ?? "Couldn't open payment. Please try again.");
  }

  // Give up the payment someone else left open; the pay buttons come back with the refresh.
  async function takeOver() {
    if (busy.current) return;
    busy.current = true;
    setPaying(true);
    setError(null);
    const res = await safeFetch("/api/pay/bill/takeover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const body = await res.json().catch(() => ({}));
    if (body.paid) setArrival("other");
    // Someone started a new payment meanwhile: wait for that one.
    if (body.wait) setTakeAt(Date.now() + body.wait);
    return stop(body.paid !== undefined || body.wait ? null : body.error ?? "Couldn't free this bill. Please try again.");
  }

  const filled = "relative h-14 w-full rounded-full bg-brand-600 px-4 text-base font-bold tabular-nums text-on shadow-lg transition hover:brightness-95 active:scale-[0.97] disabled:opacity-60";
  const quiet = "h-12 w-full rounded-full bg-white px-4 text-sm font-bold tabular-nums text-ink-800 shadow-md transition hover:bg-ink-100 active:scale-[0.97] disabled:opacity-60";
  const note = "text-center text-sm font-semibold text-ink-700";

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
              arrival !== "unpaid" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
            }`}
          >
            {arrival === "paid"
              ? "Paid. Your points are in your account."
              : arrival === "other"
              ? "Someone has just paid."
              : "Payment not completed. Nothing was charged."}
          </motion.p>
        )}
      </AnimatePresence>
      {arrival === "paid" && signedIn === false && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          <p role="status">Paid. {KEEP}</p>
          <Link href={signIn} className="flex h-11 shrink-0 items-center rounded-full bg-white px-5 font-bold text-ink-900 transition active:scale-95">
            Sign in
          </Link>
        </div>
      )}
      {earned > 0 && (
        <div className="mb-4">
          <Earned n={earned} />
        </div>
      )}

      {/* What's left */}
      <section className="rounded-3xl bg-white p-5">
        <p className="text-sm font-semibold text-ink-500">{pct > 0 ? "Left to pay" : "Table total"}</p>
        <p className="mt-1 text-4xl font-semibold tabular-nums tracking-[-0.03em] text-ink-900">{plan!.state === "paid" ? "All paid" : rm(bill.remaining)}</p>
        {pct > 0 && (
          <>
            <p className="mt-1 text-sm text-ink-500">of {rm(bill.total)}</p>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
              <motion.div className="h-full rounded-full bg-marple" initial={false} animate={{ width: `${pct}%` }} transition={{ duration: 0.4 }} />
            </div>
          </>
        )}
        {(bill.payments.length > 0 || (bill.paid_at_counter ?? 0) > 0) && (
          <ul className="mt-4 space-y-1.5 text-sm text-ink-600">
            {(bill.paid_at_counter ?? 0) > 0 && (
              <li className="flex justify-between gap-3">
                <span>Paid at the counter</span>
                <span className="tabular-nums">{rm(bill.paid_at_counter!)}</span>
              </li>
            )}
            {bill.payments.map((p, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span>
                  {p.booking
                    ? "Booking deposit"
                    : `${p.mine ? "You" : "Someone"} paid ${p.share?.mode === "equal" ? `1 of ${p.share.of} shares` : p.share?.mode === "items" ? "their items" : p.share?.mode === "mine" ? "their order" : p.share?.mode === "all" ? "the whole bill" : "the rest"}`}
                </span>
                <span className="tabular-nums">{rm(p.amount)}</span>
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
                <li key={i.id} className="flex items-start justify-between gap-3 px-4 py-3.5">
                  <span className="min-w-0">
                    <span className={`block break-words text-sm font-semibold ${i.paid ? "text-ink-500" : "text-ink-900"}`}>
                      {i.quantity} × {i.name}
                    </span>
                    {i.options && <span className="block text-xs text-ink-500">{i.options}</span>}
                    {parts.map((c) => (
                      <span key={c.id} className="mt-1 block pl-3 text-xs text-ink-600">
                        {c.quantity} × {c.name}
                        {c.options ? ` · ${c.options}` : ""}
                      </span>
                    ))}
                  </span>
                  <span className={`shrink-0 text-sm tabular-nums ${i.paid ? "font-semibold text-emerald-700" : "text-ink-700"}`}>{i.paid ? "Paid" : rm(i.line_total)}</span>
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
          <span className="tabular-nums">{rm(bill.total)}</span>
        </div>
      </section>

      {/* Pay, within thumb reach. Sticky, not fixed: it floats above the tab bar (clear of the
          raised cart button) while the bill scrolls, and settles under the totals at the end, so
          however many buttons it holds it never covers the last lines of the bill. The page fades
          out behind it, so dishes don't show between the buttons. */}
      {plan!.state !== "paid" && (
        <div className="sticky bottom-[calc(6.25rem+max(0.75rem,env(safe-area-inset-bottom)))] z-20 -mx-4 mt-4 space-y-2 px-4 before:absolute before:inset-x-0 before:-top-6 before:-bottom-28 before:-z-10 before:bg-gradient-to-t before:from-ink-50 before:from-80% before:to-transparent">
          {!sheet && (error ?? stale) && (
            <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 shadow-md">
              {error ?? stale}
            </p>
          )}
          {!settled ? (
            <div className="h-14 animate-pulse rounded-full bg-white" aria-hidden="true" />
          ) : unfinished ? (
            <>
              <button type="button" disabled={paying} onClick={() => bank(unfinished)} className={filled}>
                {paying ? "One moment…" : "Continue paying"}
              </button>
              <button type="button" disabled={paying} onClick={() => bank(unfinished, true)} className={quiet}>
                Cancel payment
              </button>
            </>
          ) : plan!.state === "held" ? (
            <>
              <p role="status" className={`${note} ${canTake ? "pb-1 pt-7" : "py-3"}`}>Someone is paying now</p>
              {canTake && (
                <button type="button" disabled={paying} onClick={takeOver} className={quiet}>
                  {paying ? "One moment…" : "Pay instead"}
                </button>
              )}
            </>
          ) : plan!.state === "counter" ? (
            <p className={`${note} py-3`}>{canPay && bill.can_pay_all && bill.subtotal < min ? `Under ${rmShort(min)}, pay at the counter` : "Pay at the counter"}</p>
          ) : (
            <>
              {/* One payment for the whole table leads: one gateway fee instead of one per diner. */}
              {plan!.all !== null && (
                <button type="button" onClick={() => choose("all")} disabled={paying} className={filled}>
                  {paying ? "Opening payment…" : `${plan!.solo ? "Pay" : "Pay for the table"} · ${rm(plan!.all)}`}
                </button>
              )}
              {plan!.mine !== null && (
                <button type="button" onClick={() => choose("mine")} disabled={paying} className={plan!.all === null ? filled : quiet}>
                  {paying && plan!.all === null ? "Opening payment…" : `Pay my order · ${rm(plan!.mine)}`}
                </button>
              )}
            </>
          )}
        </div>
      )}
      <AnimatePresence>
        {sheet && amount !== null && (
          <PaySheet
            key="pay"
            amount={amount}
            who={
              sheet === "mine" || plan!.solo ? null : signedIn ? people.join(", ") : named > 1 ? `${named} people's orders` : "All orders at this table"
            }
            guest={!signedIn}
            points={pointsFor(amount, rate)}
            signIn={`/login?redirect=${encodeURIComponent(`/order/t/${token}/bill?pay=${sheet}`)}`}
            payer={payer}
            onPayer={setPayer}
            error={error}
            paying={paying}
            onPay={() => pay(sheet)}
            onClose={() => {
              if (busy.current) return;
              setSheet(null);
              setError(null);
            }}
          />
        )}
      </AnimatePresence>
    </Shell>
  );
}

function Earned({ n }: { n: number }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
      <MascotClip pose="points" className="h-14 w-14" />
      You earned {n} points
    </div>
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
      <span className="tabular-nums">{rm(n)}</span>
    </div>
  );
}
