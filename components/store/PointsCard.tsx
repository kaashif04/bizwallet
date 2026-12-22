"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import RewardsCatalog, { Ends } from "@/components/customer/RewardsCatalog";
import { storeNames, type Place, type Reward, type Voucher } from "@/lib/places";

// A member's points at this restaurant: how close the next reward is, and the
// rewards sheet one tap away. Points are per company, so sister outlets are named.
export default function PointsCard({
  place,
  rewards,
  vouchers,
  userId,
  googleWallet,
  open: openAtStart = false,
  expireOn,
}: {
  place: Place;
  rewards: Reward[];
  vouchers: Voucher[];
  userId: string;
  googleWallet?: string; // "Add to Google Wallet" link, when it's set up
  open?: boolean; // ?rewards=1: a notification or "See my rewards" was tapped
  expireOn?: string | null; // date (YYYY-MM-DD) the points expire without a visit, once BizPos has warned
}) {
  const [points, setPoints] = useState(place.points_balance ?? 0);
  const [open, setOpen] = useState(false);
  const [gained, setGained] = useState(0); // points added since this phone last showed the card
  useEffect(() => {
    try {
      const key = `points:${place.company_id}:${userId}`;
      const last = localStorage.getItem(key);
      setGained(last === null ? 0 : Math.max(0, points - Number(last)));
      localStorage.setItem(key, String(points));
    } catch {
      // Storage blocked: no "new" tag.
    }
  }, [points, place.company_id, userId]);
  const [ios, setIos] = useState(false); // no Google Wallet on iPhone
  useEffect(() => {
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent));
    // ?rewards=1: drop it from the address first (so a refresh or Back doesn't reopen it), then open.
    if (!openAtStart) return;
    const q = new URLSearchParams(window.location.search);
    q.delete("rewards");
    history.replaceState(history.state, "", q.size ? `${location.pathname}?${q}` : location.pathname);
    setOpen(true);
  }, [openAtStart]);

  // Cheapest first here, whatever order the owner lists them in.
  const byCost = [...rewards].sort((a, b) => a.points_cost - b.points_cost);
  const ready = byCost.filter((r) => r.points_cost <= points);
  const next = byCost.find((r) => r.points_cost > points);
  const active = vouchers.filter((v) => v.status === "active");
  const best = ready[ready.length - 1];
  // The stub holds what can be used now: a voucher first, else a reward the points already cover.
  const stub =
    active.length > 1
      ? { title: `${active.length} vouchers to use`, sub: active.map((v) => v.title).join(", "), act: "See all" }
      : active.length
        ? {
            title: active[0].title,
            sub: active[0].outlet_name ? `Only at ${active[0].outlet_name}` : active[0].expires_at ? <Ends at={active[0].expires_at} /> : "Your voucher is ready",
            act: "Use it",
          }
        : best
          ? { title: ready.length > 1 ? `${ready.length} rewards to pick from` : best.name, sub: "You have enough points", act: "Redeem" }
          : null;
  // The ring is about one reward: the next one, or one that's ready while a voucher has the stub.
  const goal = active.length && best ? best : next ?? best;
  const got = !!goal && goal.points_cost <= points;
  const shared = place.branches.length > 1 ? storeNames(place.branches.map((b) => b.name), place.company) : null;
  const tier = tierLine(place);

  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="block w-full overflow-hidden rounded-3xl bg-white text-left shadow-sm transition active:scale-[0.99]"
        aria-label={`${points.toLocaleString()} points${goal ? `, ${got ? `enough for ${goal.name}` : `${(goal.points_cost - points).toLocaleString()} to ${goal.name}`}` : ""}${stub ? `. ${stub.title}` : ""}. Open rewards`}
      >
        <span
          className="flex items-center gap-3 bg-[#CA2851] bg-cover bg-top p-4 text-on"
          // Crimson silk, its folds behind the ring; a light shade on the left keeps the words crisp.
          style={{ backgroundImage: "linear-gradient(100deg, rgba(120,10,40,.4), rgba(120,10,40,.1) 75%), url(/cards/points.jpg)" }}
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
              <span className="text-[2.5rem] font-semibold leading-none tracking-[-0.03em] tabular-nums">{points.toLocaleString()}</span>
              <span className="text-base font-semibold">{points === 1 ? "point" : "points"}</span>
              {gained > 0 && (
                <motion.span
                  className="self-center whitespace-nowrap rounded-full bg-[#FFE3B3] px-2 py-0.5 text-xs font-bold text-[#861737]"
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", damping: 14, stiffness: 260, delay: 0.5 }}
                >
                  +{gained.toLocaleString()} new
                </motion.span>
              )}
            </span>
            <span className="mt-1.5 line-clamp-2 text-sm font-medium leading-snug">
              {!goal ? "Every order here adds more" : got ? `Enough for ${goal.name}` : `${(goal.points_cost - points).toLocaleString()} more for ${goal.name}`}
            </span>
            {!stub && goal && <span className="mt-1.5 block text-sm font-bold">See rewards ›</span>}
          </span>
          <Goal reward={goal} pct={goal ? Math.min(1, points / goal.points_cost) : 0} />
        </span>

        {stub && (
          <span className="relative flex items-center gap-3 border-t-2 border-dashed border-ink-200 px-4 py-3">
            {/* The two punched holes of a ticket, in the page's colour. */}
            <span className="absolute -left-2 -top-[9px] h-4 w-4 rounded-full bg-ink-50" />
            <span className="absolute -right-2 -top-[9px] h-4 w-4 rounded-full bg-ink-50" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-bold text-ink-900">{stub.title}</span>
              {typeof stub.sub === "string" ? <span className="block truncate text-xs text-ink-600">{stub.sub}</span> : stub.sub}
            </span>
            <span className="shrink-0 rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-on">{stub.act}</span>
          </span>
        )}
      </button>

      {(place.tier.name || tier) && (
        <p className="mt-2.5 flex flex-wrap items-center gap-x-2 px-1 text-sm text-ink-600">
          {place.tier.name && (
            <span className="inline-flex items-center gap-1.5 font-bold text-ink-900">
              <span className="h-2.5 w-2.5 rounded-full ring-1 ring-ink-300" style={{ backgroundColor: place.tier.color ?? "#FBFAF7" }} />
              {place.tier.name}
              {!!place.tier.discount && ` · ${Number(place.tier.discount)}% off`}
            </span>
          )}
          {tier}
        </p>
      )}
      {expireOn && points > 0 && (
        <p className="mt-2 px-1 text-sm font-semibold text-amber-700">
          {points.toLocaleString()} pts expire on{" "}
          {new Date(`${expireOn}T00:00:00+08:00`).toLocaleDateString("en-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short" })}. Visit before then to keep them.
        </p>
      )}

      {googleWallet && !ios && (
        <a
          href={googleWallet}
          className="mt-3 flex h-12 items-center justify-center gap-2 rounded-full bg-black text-sm font-semibold text-white transition active:scale-[0.99]"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3" y="6" width="18" height="13" rx="3" />
            <path d="M3 10h18M16 14.5h2" strokeLinecap="round" />
          </svg>
          Add to Google Wallet
        </a>
      )}

      <AnimatePresence>
        {open && (
          <RewardsCatalog
            onClose={() => setOpen(false)}
            points={points}
            userId={userId}
            rewards={rewards}
            vouchers={vouchers}
            onRedeemed={setPoints}
            where={shared}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

// What the points are building towards: the dish's photo (or RM off, or the bun with its pouch) inside a ring that fills up.
function Goal({ reward, pct }: { reward?: Reward; pct: number }) {
  return (
    <span className="relative block h-20 w-20 shrink-0" aria-hidden="true">
      <span className="absolute inset-2 flex items-center justify-center overflow-hidden rounded-full bg-[#FFF6EA] text-lg font-bold tracking-tight text-[#A81E43]">
        {reward?.image_url ? (
          <img src={reward.image_url} alt="" className="h-full w-full object-cover" />
        ) : reward?.kind === "voucher" && reward.value ? (
          `RM${Number(reward.value)}`
        ) : (
          <img src="/mascot/points-sm.webp" alt="" className="h-full w-full object-contain p-0.5" />
        )}
      </span>
      {reward && (
        <svg viewBox="0 0 80 80" className="absolute inset-0 -rotate-90" fill="none" strokeWidth={5}>
          <circle cx="40" cy="40" r="36.5" className="stroke-black/25" />
          {pct > 0 && (
            <motion.circle
              cx="40"
              cy="40"
              r="36.5"
              stroke="#FFE3B3"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: Math.max(pct, 0.03) }} // a small balance still shows
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            />
          )}
        </svg>
      )}
    </span>
  );
}

// Beside the tier's name: "until 31 Mar 2027, 220 pts more to keep it", or "320 pts to Silver".
function tierLine(place: Place): string | null {
  const earned = place.tier_points ?? place.points_earned ?? 0;
  const parts: string[] = [];
  if (place.tier_until && place.tier.name) {
    const until = new Date(place.tier_until).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
    parts.push(`until ${until}`);
    const keep = (place.tier.points_required ?? 0) - earned;
    if (keep > 0) parts.push(`earn ${keep.toLocaleString()} more pts to keep it`);
  }
  if (place.next_tier) {
    const off = place.next_tier.points_required - earned;
    if (off > 0) parts.push(`${off.toLocaleString()} more pts to ${place.next_tier.name}`);
  }
  return parts.length ? parts.join(", ") : null;
}
