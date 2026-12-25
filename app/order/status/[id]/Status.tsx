"use client";

import InstallCard from "@/components/InstallCard";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { currencySymbol } from "@/lib/format";
import { deliveryLabel, pickupLabel } from "@/components/order/PickupTime";
import HomeButton from "@/components/order/HomeButton";
import StatusOrb, { type OrbStage } from "@/components/order/StatusOrb";
import { MascotClip } from "@/components/MascotClip";
import { SeasonFall, SeasonPeek, SeasonScene } from "@/components/Season";
import type { Season } from "@/lib/season";
import AnimatedNumber from "@/components/customer/AnimatedNumber";
import { dayLabel, windowLabel } from "@/lib/preorder";
import { plain, safeFetch, loadClaimToken, loadContact, loadMenuPath, loadOrderPoints, phoneOk, saveContact, tableOrders, type GuestContact, type GuestOrderStatus, type TableBill } from "@/lib/guest-order";
import { loadTableBill, payNext, rm } from "@/lib/table-bill";

const STEPS: Record<string, string> = {
  awaiting_payment: "Waiting for your payment",
  pending: "Waiting for the outlet to confirm",
  queued: "Sent to the kitchen",
  preparing: "Being prepared",
  ready: "Your order is ready",
  served: "Collected. Enjoy your meal.",
};

const TRACK = [
  { key: "queued", label: "Sent" },
  { key: "preparing", label: "Preparing" },
  { key: "ready", label: "Ready" },
  { key: "served", label: "Collected" },
] as const;

// Progress through the kitchen as a 0-based step; -1 = not accepted yet.
const DELIVERY: Record<string, string> = {
  waiting: "We book your driver once the kitchen has your order.",
  booking: "Finding you a driver…",
  assigning: "Finding you a driver…",
  on_going: "Your driver is on the way to the restaurant.",
  picked_up: "Your food is on its way to you.",
  completed: "Delivered. Enjoy!",
  cancelled: "Delivery cancelled.",
  rider: "Our own rider brings it to you once it's ready.",
};

function stepOf(o: GuestOrderStatus): number {
  if (o.status !== "accepted") return -1;
  const i = Math.max(0, TRACK.findIndex((t) => t.key === (o.kitchen_status ?? "queued")));
  // No "Ready" step when the kitchen doesn't mark it: served is the third (Completed) step.
  return o.kitchen_marks_ready === false && i === 3 ? 2 : i;
}

// id: the order. billSplit: the table's bill can be paid from the phone. season: festive touches today, if any.
export default function Status({ id, billSplit, season }: { id: string; billSplit: boolean; season: Season | null }) {
  const [supabase] = useState(() => createClient());
  const [claimToken, setClaimToken] = useState<string | null | undefined>(undefined);
  const [order, setOrder] = useState<GuestOrderStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const claimTried = useRef(false);

  const [menuPath, setMenuPath] = useState<string | null>(null);
  const tableToken = menuPath?.match(/^\/order\/t\/([\w-]+)\/menu$/)?.[1];
  // The table's whole bill. undefined: not read yet.
  const [bill, setBill] = useState<TableBill | null | undefined>(undefined);
  const pickupOutlet = menuPath?.match(/^\/order\/p\/([0-9a-f-]{36})/)?.[1];
  // Arrived from placing (?placed=1) or from the bank (?paid=1|0).
  const [arrival, setArrival] = useState<"placed" | "paid" | "unpaid" | null>(null);
  const [paying, setPaying] = useState(false);
  // Signed out: the details they paid with last time, else a phone to type here.
  const [contact, setContact] = useState<GuestContact | null>(null);
  const [phone, setPhone] = useState("");
  const [points, setPoints] = useState(0);
  useEffect(() => {
    setContact(loadContact());
    setPoints(loadOrderPoints(id));
    supabase.auth.getUser().then(({ data }) => data.user && setSignedIn(true));
  }, [id, supabase]);
  // Points this order earned (BizPos adds them when the bill is paid; RLS: own rows).
  const [earned, setEarned] = useState(0);
  const linkedPaid = !!(order?.member_linked && order.paid);
  useEffect(() => {
    if (!linkedPaid) return;
    let tries = 0;
    const read = () =>
      supabase
        .from("loyalty_transactions")
        .select("points")
        .eq("transaction_id", id)
        .eq("type", "earn")
        .then(({ data }) => {
          const n = (data ?? []).reduce((a, r) => a + r.points, 0);
          if (n > 0) setEarned(n);
          else if (++tries < 6) window.setTimeout(read, 5000); // the award can land a moment after payment
        });
    read();
  }, [linkedPaid, supabase, id]);
  // Where "See rewards" goes: the restaurant's page (pickup) or the table's home.
  const rewardsHref = pickupOutlet
    ? `/s/${pickupOutlet}?rewards=1`
    : menuPath?.replace(/\/menu$/, "") ?? "/customer/dashboard";
  // A paid order the outlet cancelled: the owner pays it back in Billplz and marks it.
  const [paidBackAt, setPaidBackAt] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    // Another device, or local storage cleared: a signed-in member can still
    // open their own order (RLS lets them read its claim token).
    const local = loadClaimToken(id);
    if (local) setClaimToken(local);
    else
      supabase
        .from("guest_orders")
        .select("claim_token")
        .eq("id", id)
        .maybeSingle()
        .then(({ data }) => setClaimToken(data?.claim_token ?? null));
    setMenuPath(loadMenuPath(id));
    const q = new URLSearchParams(window.location.search);
    const a = q.get("paid") === "1" ? "paid" : q.get("paid") === "0" ? "unpaid" : q.get("placed") ? "placed" : null;
    setArrival(a);
    if (a) history.replaceState(history.state, "", window.location.pathname);
    if (a === "placed" || a === "paid") {
      const t = window.setTimeout(() => setArrival(null), 2200);
      return () => window.clearTimeout(t);
    }
  }, [id, supabase]);

  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // Cancel, or switch a table order to pay-at-the-counter. The server kills any open bank bill first.
  async function change(action: "cancel" | "counter") {
    setCancelling(true);
    setError(null);
    const res = await safeFetch("/api/pay/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: id, claim_token: claimToken, action }),
    });
    const body = await res.json().catch(() => ({}));
    setCancelling(false);
    setConfirmCancel(false);
    if (!res.ok) setError(body.error ?? "Something went wrong. Please try again.");
    refresh();
  }
  const cancel = () => change("cancel");

  async function pay() {
    const guest = signedIn ? null : contact ?? (phoneOk(phone) ? { mobile: phone.trim() } : null);
    if (!signedIn && !guest) return setError("Add your phone number to pay.");
    if (guest && !contact) saveContact(guest);
    setPaying(true);
    setError(null);
    const res = await safeFetch("/api/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: id, claim_token: claimToken, ...guest }),
    });
    const body = await res.json().catch(() => ({}));
    if (body.url) return window.location.assign(body.url);
    setPaying(false);
    if (body.paid) refresh();
    else setError(body.error ?? "Couldn't open payment. Please try again.");
  }

  const refresh = useCallback(async () => {
    if (!claimToken) return;
    const [{ data, error }, table] = await Promise.all([
      supabase.rpc("guest_order_status", { p_id: id, p_claim_token: claimToken }),
      tableToken ? loadTableBill(supabase, tableToken, tableOrders(tableToken)) : null,
    ]);
    // A refresh that failed keeps the last bill; no bill read at all falls back to the order's own total.
    setBill((was) => table?.bill ?? was ?? null);
    if (error) setError(plain(error.message));
    else if (data) setOrder(data as GuestOrderStatus);
  }, [supabase, id, claimToken, tableToken]);

  // Anon can't subscribe to realtime on BizEazy POS tables, so poll.
  // Prepaid pickup is paid from the start, so keep following the kitchen until it's ready.
  const ended = order?.status === "rejected" || order?.status === "cancelled";
  const owing = bill?.open && bill.remaining > 0 ? bill : null;
  const done =
    ended ||
    (order?.paid && !owing && order.member_linked &&
      // a pickup keeps going until the counter marks it collected; a table order ends at ready
      (order.kitchen_status === "served" || (!!order.table_label && order.kitchen_status === "ready")) &&
      // a delivery keeps following the driver until it arrives
      (!order.delivery || ["completed", "cancelled"].includes(order.delivery.status)));
  useEffect(() => {
    refresh();
    if (done) return;
    const t = window.setInterval(refresh, 5000);
    return () => window.clearInterval(t);
  }, [refresh, done]);
  // Back from another app or a locked phone: show the live order straight away.
  useEffect(() => {
    const onShow = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [refresh]);

  const refundOwed = order?.status === "rejected" && order.paid;
  useEffect(() => {
    if (!refundOwed) return;
    supabase
      .from("guest_orders")
      .select("paid_back_at")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => setPaidBackAt(data?.paid_back_at ?? null));
  }, [supabase, id, refundOwed]);

  const step = order ? stepOf(order) : -1;
  const isReady = order?.kitchen_status === "ready";
  useEffect(() => {
    if (!isReady) return;
    navigator.vibrate?.([30, 60, 30]);
    // Seen from another tab or the app switcher too.
    const was = document.title;
    document.title = "✅ Ready · " + was;
    return () => {
      document.title = was;
    };
  }, [isReady]);

  // Pickup: when it should be ready, by what's in it and how busy the kitchen is (/api/order/eta).
  const [readyBy, setReadyBy] = useState<number | null>(null);
  const timing = !!order?.paid && order.status === "accepted" && !order.table_label && !order.delivery && !order.pickup_at &&
    ["queued", "preparing"].includes(order.kitchen_status ?? "queued");
  useEffect(() => {
    if (!timing || !claimToken) return;
    safeFetch("/api/order/eta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: id, claim_token: claimToken }),
    })
      .then((r) => r.json())
      .then((b) => b.ready_by && setReadyBy(new Date(b.ready_by).getTime()))
      .catch(() => {});
  }, [timing, claimToken, id]);
  const minsLeft = readyBy === null ? null : Math.ceil((readyBy - Date.now()) / 60_000);

  // Signed in (e.g. just came back from sign-up) but the order isn't linked
  // yet: claim it so the bill earns points.
  useEffect(() => {
    if (!claimToken || !order || order.member_linked || claimTried.current) return;
    claimTried.current = true;
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      setSignedIn(true);
      const { data: member } = await supabase.from("members").select("id").maybeSingle();
      if (!member) return; // e.g. a BizEazy POS staff account
      const { error } = await supabase.rpc("claim_guest_order", {
        p_id: id,
        p_claim_token: claimToken,
      });
      if (error) setError(plain(error.message));
      else refresh();
    })();
  }, [supabase, id, claimToken, order, refresh]);

  if (claimToken === null) {
    return (
      <Shell>
        <HomeButton />
        <h1 className="mt-5 text-2xl text-slate-900">Order not found on this device</h1>
        <p className="mt-2 text-sm text-slate-600">
          Order status can only be viewed on the phone that placed it. Ask our staff if you need help.
        </p>
      </Shell>
    );
  }

  if (!order) {
    return (
      <Shell>
        {error ? (
          <p role="alert" className="text-sm text-red-700">{error}</p>
        ) : (
          <div className="h-24 animate-pulse rounded-2xl bg-white" aria-busy="true" />
        )}
      </Shell>
    );
  }

  const sym = currencySymbol("MYR");
  // The table's one filled button: paying, when that's possible here, else ordering more.
  const next: { href?: string; mode?: string | null; label?: string; note?: string } =
    owing && tableToken ? payNext(owing, billSplit, tableToken) : { note: "Pay at the counter" };
  const payHref = !ended && order.status !== "awaiting_payment" && order.table_label ? next.href : undefined;
  const pill = order.table_label ? "bg-brand-50 text-brand-700 hover:bg-brand-100" : "bg-brand-600 text-on shadow-sm hover:brightness-95";
  // A pre-order's day and window (null for every other order).
  const slot = order.preorder_date && order.preorder_window ? { date: order.preorder_date, window: order.preorder_window, delivery: !!order.delivery } : null;
  const slotText = slot && `${slot.delivery ? "Delivering" : "Pickup"} ${dayLabel(slot.date)}, ${windowLabel(slot.window)}`;
  const headline =
    order.status === "cancelled"
      ? "Your order was cancelled by the restaurant"
      : order.status === "rejected"
      ? order.reject_reason === "Cancelled by customer"
        ? "Order cancelled"
        : "The outlet couldn't take this order"
      : order.status === "pending" && order.paid && slotText && (order.scheduled ?? true)
        ? slotText
      : order.status === "pending" && order.paid && order.pickup_at && new Date(order.pickup_at) > new Date()
        ? order.delivery
          ? `${deliveryLabel(order.pickup_at)}. We start it just before.`
          : `Booked for ${pickupLabel(order.pickup_at)}. We start it just before.`
      : order.status === "awaiting_payment" || order.status === "pending"
        ? STEPS[order.status]
        : order.delivery?.status === "picked_up"
          ? "On its way to you"
        : order.delivery?.status === "completed"
          ? "Delivered. Enjoy!"
        : !order.table_label && order.kitchen_status === "ready"
          ? order.delivery
            ? order.delivery.own ? "Ready. Our rider is heading out soon." : "Ready. Your driver picks it up soon."
            : "Ready. Collect it at the counter."
          : order.kitchen_marks_ready === false && order.kitchen_status === "served" && (order.table_label || order.delivery)
            ? "Completed"
            : STEPS[order.kitchen_status ?? "queued"];
  const stage: OrbStage =
    order.status === "rejected" || order.status === "cancelled"
      ? "rejected"
      : order.status === "awaiting_payment"
        ? "pay"
        : order.status === "pending"
          ? "pending"
          : order.delivery?.status === "picked_up"
            ? "delivering"
            : (order.kitchen_status ?? "queued");

  return (
    <Shell>
      <AnimatePresence>
        {(arrival === "placed" || arrival === "paid") && order.status !== "awaiting_payment" && (
          <motion.div
            key="arrival"
            role="status"
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink-50/70 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setArrival(null)}
          >
            <motion.div
              className="relative w-72"
              initial={{ scale: 0.9, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 24 }}
            >
              {season && <SeasonPeek season={season} className="-top-11 right-8 [--hide:0,3rem]" />}
              <div className="relative rounded-2xl bg-white px-6 py-7 text-center shadow-xl">
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <svg viewBox="0 0 48 48" className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <motion.path d="M12 25l8 8 16-17" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4, delay: 0.15 }} />
                </svg>
              </span>
              <p className="mt-4 text-lg font-bold text-ink-900">{arrival === "paid" ? "Payment received" : "Order placed"}</p>
              <p className="mt-1 text-sm text-ink-500">{order.status === "pending" ? (slotText ?? "Waiting for the outlet to confirm") : "Sent to the kitchen"}</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <span className="flex items-center gap-2">
        {/* Home is the table's Home, or the restaurant's page for pickup. */}
        <HomeButton
          href={
            menuPath?.startsWith("/order/t/")
              ? menuPath.replace(/\/menu$/, "")
              : menuPath?.startsWith("/order/p/")
                ? menuPath.replace("/order/p/", "/s/")
                : undefined
          }
        />
        <span className="rounded-full bg-brand-50 px-2.5 py-1 text-2xs font-bold text-brand-700">
          {order.table_label
            ? `Table ${order.table_label}`
            : slot
              ? `Pre-order · ${dayLabel(slot.date)}`
            : order.delivery
              ? order.pickup_at
                ? deliveryLabel(order.pickup_at)
                : "Delivery"
              : order.pickup_at
                ? `Pickup · ${pickupLabel(order.pickup_at)}`
                : "Pickup order"}
        </span>
      </span>
      <div className="relative mt-6">
        {/* Not while they still have to pay, or when the order fell through. */}
        {season && stage !== "pay" && stage !== "rejected" && (
          <>
            <SeasonFall season={season} />
            {/* The bun stands in the middle of it, so no year behind its head. */}
            <SeasonScene season={{ ...season, newYear: 0 }} className="absolute bottom-0 left-1/2 w-full max-w-[21rem] -translate-x-1/2" />
          </>
        )}
        <StatusOrb stage={stage} />
      </div>
      <motion.h1
        key={headline}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="mt-5 text-center text-[1.75rem] leading-tight tracking-[-0.03em] text-ink-900"
        aria-live="polite"
      >
        {headline}
      </motion.h1>
      {headline === slotText && (
        <p className="mt-2 text-center text-sm text-ink-500">Paid and booked. The kitchen starts it on the day; we&apos;ll show it here.</p>
      )}

      {order.status === "awaiting_payment" && (
        <div className="mt-5 rounded-2xl bg-white p-5 text-center">
          <p className="text-sm text-ink-500">
            {arrival === "unpaid"
              ? "The payment wasn't completed. Nothing was charged and the kitchen hasn't started."
              : "The kitchen starts once you've paid."}
          </p>
          {!signedIn && !contact && (
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="Your phone number"
              aria-label="Your phone number"
              className="mt-4 w-full rounded-xl bg-ink-50 px-4 py-3 text-center text-base placeholder:text-ink-500"
            />
          )}
          <button
            type="button"
            onClick={pay}
            disabled={paying}
            className="mt-4 h-12 w-full rounded-full bg-brand-600 text-sm font-bold text-on shadow-sm transition hover:brightness-95 active:scale-[0.97] disabled:opacity-60"
          >
            {paying ? "One moment…" : `Pay ${sym}${Number(order.amount_due ?? 0).toFixed(2)} with FPX`}
          </button>
          {order.table_label && (
            <button
              type="button"
              onClick={() => change("counter")}
              disabled={paying || cancelling}
              className="mt-2 h-11 w-full rounded-full text-sm font-semibold text-ink-700 transition active:scale-[0.97] disabled:opacity-60"
            >
              Pay at the counter instead
            </button>
          )}
          {/* Next to the button: at the page's foot it's off-screen and Pay seems to do nothing. */}
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>
          )}
        </div>
      )}

      {!ended && (
        <Track
          // A delivery's last step is the driver on the way (from Lalamove), not a counter collection.
          // A pickup whose kitchen doesn't mark ready goes straight from Preparing to Collected.
          third={order.kitchen_marks_ready !== false ? "Ready" : order.table_label || order.delivery ? "Completed" : "Collected"}
          step={order.delivery && ["picked_up", "completed"].includes(order.delivery.status) ? 3 : step}
          last={order.table_label || (order.kitchen_marks_ready === false && !order.delivery) ? null : order.delivery ? "On the way" : "Collected"}
        />
      )}
      {order.delivery && order.paid && (
        <div className="mt-5 rounded-2xl bg-white px-4 py-3 text-sm">
          <p className="font-bold text-ink-900" aria-live="polite">
            {order.delivery.own && order.delivery.status === "waiting"
              ? "Our own rider delivers this once the kitchen has your order."
              : DELIVERY[order.delivery.status] ?? DELIVERY.booking}
          </p>
          <p className="mt-0.5 text-ink-500">
            {order.delivery.address}
            {order.delivery.unit ? ` · ${order.delivery.unit}` : ""}
          </p>
          {order.delivery.driver && (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 text-ink-800">
              <span>
                {order.delivery.driver.name} · {order.delivery.driver.plate}
              </span>
              <a href={`tel:${order.delivery.driver.phone}`} className="font-bold text-brand-700">
                Call driver
              </a>
            </p>
          )}
          {order.delivery.share_link && order.delivery.status !== "completed" && (
            <a
              href={order.delivery.share_link}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex h-12 items-center justify-center gap-2 rounded-full bg-brand-600 text-sm font-bold text-on shadow-sm active:scale-[0.97]"
            >
              <span className="h-2 w-2 animate-pulse rounded-full bg-white" aria-hidden="true" />
              Track your driver live
            </a>
          )}
        </div>
      )}
      {order.status === "cancelled" && (
        <p className="mt-2 text-center text-sm text-ink-500">
          {order.paid ? "The restaurant will refund what you paid." : "No payment was taken."}
        </p>
      )}
      {order.status === "rejected" && order.reject_reason && order.reject_reason !== "Cancelled by customer" && (
        <p className="mt-2 text-center text-sm text-ink-500">{order.reject_reason}</p>
      )}
      {refundOwed && paidBackAt !== undefined && (
        <p className="mt-5 flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm text-ink-800">
          <span className={`h-2 w-2 shrink-0 rounded-full ${paidBackAt ? "bg-emerald-500" : "bg-amber-500"}`} />
          {paidBackAt
            ? `Refunded ${sym}${Number(order.amount_due ?? 0).toFixed(2)} on ${new Date(paidBackAt).toLocaleDateString("en-MY", { timeZone: "Asia/Kuala_Lumpur", dateStyle: "medium" })}.`
            : `Your ${sym}${Number(order.amount_due ?? 0).toFixed(2)} will be refunded to your bank account by the restaurant.`}
        </p>
      )}

      {!ended && order.status !== "awaiting_payment" && !!order.table_label && (owing || bill === undefined || order.table_due != null) ? (
        <section className={`mt-6 rounded-3xl bg-white p-5 ${bill === undefined ? "h-44" : ""}`} aria-label="Table bill" aria-busy={bill === undefined}>
          {bill !== undefined && (
            <>
              {order.paid && <p className="mb-2 text-sm font-semibold text-emerald-700">Your order is paid</p>}
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <span className="text-sm font-semibold text-ink-600">
                  {order.paid ? "Rest of the table" : owing && owing.remaining < owing.total ? "Left to pay" : "Table total"}
                  {!payHref && <span role="status" className="block text-ink-900">{next.note}</span>}
                </span>
                <span className="text-2xl font-semibold tabular-nums tracking-[-0.02em] text-ink-900">{rm(owing?.remaining ?? order.table_due ?? 0)}</span>
              </div>
              {payHref && (
                <>
                  <Link
                    href={payHref}
                    className="mt-4 flex h-14 w-full items-center justify-center rounded-full bg-brand-600 px-4 text-base font-bold tabular-nums text-on shadow-sm transition hover:brightness-95 active:scale-[0.97]"
                  >
                    {next.mode === "mine" && owing ? `${next.label} · ${rm(owing.my_due)}` : next.label}
                  </Link>
                  <p className="mt-3 text-center text-sm text-ink-500">Or pay at the counter</p>
                </>
              )}
            </>
          )}
        </section>
      ) : (
        !ended && order.status !== "awaiting_payment" && order.paid && (
          <p className="mt-6 rounded-2xl bg-white px-4 py-3 text-sm font-medium text-ink-800">
            {order.table_label
              ? "Paid. Your food comes to your table, and you can leave when you're done."
              : order.delivery
                ? order.delivery.own ? "Paid. Our own rider brings it to you." : "Paid. A Lalamove driver brings it to you."
                : order.kitchen_status === "served"
                  ? "Paid and collected. Thank you!"
                  : order.kitchen_status === "ready"
                    ? "Paid. It's ready at the counter."
                    : timing && minsLeft !== null
                      ? minsLeft > 1
                        ? `Paid. Ready in about ${minsLeft} min. Collect it at the counter.`
                        : "Paid. Almost ready. Collect it at the counter."
                      : "Paid. Collect it at the counter when it's ready."}
          </p>
        )
      )}

      {order.status !== "awaiting_payment" && (
        <>
      {/* Orders placed before the menu path was saved fall back to the
          previous page, which is the menu the order came from. */}
      <button
        type="button"
        onClick={() => {
          if (menuPath) window.location.assign(menuPath);
          else if (window.history.length > 1) window.history.back();
          else window.location.assign("/");
        }}
        className={`mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-bold shadow-sm transition active:scale-[0.97] ${
          payHref || (order.table_label && bill === undefined) ? "bg-white text-ink-800 hover:bg-ink-100" : "bg-brand-600 text-on hover:brightness-95"
        }`}
      >
        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
          <path d="M8 3v10M3 8h10" />
        </svg>
        {ended ? "Back to the menu" : order.paid && !order.table_label ? "Order again" : "Order more"}
      </button>
        </>
      )}

      {order.table_bill ? (
        <section className="mt-6 rounded-2xl bg-white px-4 py-3">
          <p className="flex justify-between text-sm font-bold text-ink-900">
            <span>Table order</span>
            <span className="text-emerald-700">Paid in full</span>
          </p>
          <ul className="mt-2 divide-y divide-ink-100">
            {order.table_bill.items.map((i, n) =>
              i.parent_id ? (
                <li key={n} className="py-1 pl-3 text-xs text-slate-500">
                  {i.quantity} × {i.name}
                </li>
              ) : (
                <li key={n} className="flex justify-between gap-4 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium text-slate-900">
                      {i.quantity} × {i.name}
                    </span>
                    {i.mine ? (
                      <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">You</span>
                    ) : (
                      <span className="ml-2 text-xs text-slate-500">{i.who}</span>
                    )}
                    {i.options && <span className="block text-xs text-slate-500">{i.options}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums text-slate-700">
                    {sym}
                    {Number(i.line_total).toFixed(2)}
                  </span>
                </li>
              )
            )}
          </ul>
          <p className="flex justify-between border-t border-ink-100 pt-3 text-sm font-bold text-ink-900">
            <span>Total</span>
            <span className="tabular-nums">
              {sym}
              {Number(order.table_bill.total).toFixed(2)}
            </span>
          </p>
        </section>
      ) : (
      <ul className="mt-6 divide-y divide-ink-100 rounded-2xl bg-white px-4">
        {order.items.map((i, n) => (
          <li key={n} className="flex justify-between gap-4 py-3 text-sm">
            <span className="min-w-0">
              <span className="font-medium text-slate-900">
                {i.quantity} × {i.name}
              </span>
              {i.modifier_summary && (
                <span className="block text-xs text-slate-500">{i.modifier_summary}</span>
              )}
              {i.added_by_staff && (
                <span className="mt-0.5 block text-xs font-semibold text-brand-700">Added by the restaurant</span>
              )}
            </span>
            <span className="shrink-0 tabular-nums text-slate-700">
              {sym}
              {((Number(i.unit_price) + Number(i.modifier_delta)) * i.quantity).toFixed(2)}
            </span>
          </li>
        ))}
        {(order.cancelled_items ?? []).map((c, n) => (
          <li key={`x${n}`} className="py-3 text-sm">
            <span className="block text-ink-500 line-through">
              {c.quantity} × {c.name}
            </span>
            {c.options && <span className="block text-xs text-ink-500 line-through">{c.options}</span>}
            <span className="mt-0.5 block text-xs font-semibold text-rose-700">
              Cancelled by the restaurant{c.reason ? ` · ${c.reason}` : ""}
            </span>
          </li>
        ))}
      </ul>
      )}
      {/* The table order above already has the total; this order's own breakdown would repeat it. */}
      {order.table_bill ? null : Number(order.amount_due ?? 0) > Number(order.subtotal) ? (
        <div className="mt-3 space-y-1 px-4 text-sm">
          <div className="flex justify-between text-ink-500">
            <span>Subtotal</span>
            <span className="tabular-nums">
              {sym}
              {Number(order.subtotal).toFixed(2)}
            </span>
          </div>
          {order.delivery && (
            <div className="flex justify-between text-ink-500">
              <span>Delivery fee</span>
              <span className="tabular-nums">
                {Number(order.delivery.fee ?? 0) === 0 ? "Free" : `${sym}${Number(order.delivery.fee).toFixed(2)}`}
              </span>
            </div>
          )}
          {Number(order.amount_due) - Number(order.subtotal) - Number(order.delivery?.fee ?? 0) > 0.004 && (
            <div className="flex justify-between text-ink-500">
              <span>Small order fee</span>
              <span className="tabular-nums">
                {sym}
                {(Number(order.amount_due) - Number(order.subtotal) - Number(order.delivery?.fee ?? 0)).toFixed(2)}
              </span>
            </div>
          )}
          <div className="flex justify-between pt-1 font-bold">
            <span>Total</span>
            <span className="tabular-nums">
              {sym}
              {Number(order.amount_due).toFixed(2)}
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex justify-between px-4 text-sm font-bold">
          <span>Subtotal</span>
          <span className="tabular-nums">
            {sym}
            {Number(order.subtotal).toFixed(2)}
          </span>
        </div>
      )}

      {order.status !== "rejected" && !order.member_linked && !signedIn && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          className="mt-8 rounded-2xl bg-white p-5"
        >
          <p className="text-lg font-bold text-ink-900">
            {points > 0 ? `${points.toLocaleString()} points waiting for you` : "Earn points on this order"}
          </p>
          <p className="mt-1 text-sm text-ink-500">Sign in or join free and they go into your rewards here.</p>
          <Link
            href={`/login?redirect=${encodeURIComponent(`/order/status/${id}`)}`}
            className={`mt-4 inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition active:scale-[0.97] ${pill}`}
          >
            Sign in or join
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </Link>
        </motion.div>
      )}
      {order.member_linked && earned > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", damping: 20, stiffness: 260 }}
          className="mt-8 flex flex-wrap items-center gap-4 rounded-2xl bg-white p-5"
        >
          <MascotClip pose="points" className="h-16 w-16" />
          <div className="min-w-0 flex-1">
            <p className="text-3xl font-semibold leading-none tracking-[-0.02em] text-brand-700 tabular-nums">
              +<AnimatedNumber value={earned} /> <span className="text-base font-bold">points</span>
            </p>
            <p className="mt-1.5 text-sm text-ink-600">Added to your card for this order.</p>
          </div>
          <Link
            href={rewardsHref}
            className={`flex min-h-11 w-full items-center justify-center rounded-full px-4 text-sm font-bold transition active:scale-[0.98] ${pill}`}
          >
            See rewards
          </Link>
        </motion.div>
      )}
      {order.member_linked && earned === 0 && (
        <div className="mt-8 flex items-center justify-between gap-4 rounded-2xl bg-white p-5">
          <p className="text-sm text-slate-600">
            {order.paid ? "Linked to your account. Your points are on their way." : "Linked to your account. Points are added once the bill is paid."}
          </p>
          <Link
            href={rewardsHref}
            className={`flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-bold transition active:scale-[0.98] ${pill}`}
          >
            My account
          </Link>
        </div>
      )}
      {/* Until the outlet confirms, the customer can take it back. */}
      {(order.status === "awaiting_payment" || (order.status === "pending" && !order.paid)) && (
        <div className="mt-8 text-center">
          <AnimatePresence mode="wait" initial={false}>
            {confirmCancel ? (
              <motion.div
                key="confirm"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="rounded-2xl bg-white p-4"
              >
                <p className="text-sm font-bold text-ink-900">Cancel this order?</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="h-11 rounded-full bg-ink-50 text-sm font-bold text-ink-700 shadow-well transition active:scale-[0.97]"
                  >
                    Keep it
                  </button>
                  <button
                    type="button"
                    onClick={cancel}
                    disabled={cancelling}
                    className="h-11 rounded-full bg-rose-600 text-sm font-bold text-on shadow-sm transition active:scale-[0.97] disabled:opacity-60"
                  >
                    {cancelling ? "Cancelling…" : "Yes, cancel"}
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.button
                key="ask"
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setConfirmCancel(true)}
                className="h-11 rounded-full px-5 text-sm font-bold text-rose-700 transition hover:bg-rose-50"
              >
                Cancel order
              </motion.button>
            )}
          </AnimatePresence>
          <p className="mt-1 text-xs text-ink-500">You can cancel until the restaurant confirms it.</p>
        </div>
      )}
      {step >= 0 && <InstallCard />}
      {error && order.status !== "awaiting_payment" && (
        <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>
      )}
    </Shell>
  );
}

// The kitchen stops at Ready. Pickups add Collected (POS staff tap it), deliveries On the way.
function Track({ step, last, third }: { step: number; last: string | null; third: string }) {
  const first = [TRACK[0], TRACK[1], { key: "ready", label: third }];
  const steps = last ? [...first, { key: "last", label: last }] : first;
  return (
    <ol className={`mt-6 grid gap-2 ${last ? "grid-cols-4" : "grid-cols-3"}`} aria-label="Order progress">
      {steps.map((t, i) => {
        const done = i <= step;
        const current = i === step;
        return (
          <li key={t.key} aria-current={current ? "step" : undefined}>
            <div className="relative h-2 overflow-hidden rounded-full bg-ink-100 shadow-well">
              <motion.div
                className="absolute inset-y-0 left-0 rounded-full bg-marple"
                initial={false}
                animate={{ width: done ? "100%" : "0%" }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1], delay: i * 0.04 }}
              />
              {current && i < steps.length - 1 && (
                <motion.div
                  className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent"
                  animate={{ x: ["-100%", "220%"] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
                />
              )}
            </div>
            <p className={`mt-2 text-xs font-semibold ${done ? "text-slate-900" : "text-slate-500"}`}>{t.label}</p>
          </li>
        );
      })}
    </ol>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-ink-50">
      <div className="mx-auto max-w-md px-4 pb-12 pt-[max(1.5rem,env(safe-area-inset-top))]">{children}</div>
    </main>
  );
}
