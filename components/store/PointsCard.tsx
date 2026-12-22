"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import RewardsCatalog from "@/components/customer/RewardsCatalog";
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

  const ready = [...rewards].reverse().find((r) => r.points_cost <= points);
  const next = rewards.find((r) => r.points_cost > points);
  const pct = next ? Math.min(100, Math.round((points / next.points_cost) * 100)) : 100;
  const unused = vouchers.filter((v) => v.status === "active").length;
  const vouchersLabel = `${unused} voucher${unused > 1 ? "s" : ""} to use`;
  const shared = place.branches.length > 1 ? storeNames(place.branches.map((b) => b.name), place.company) : null;

  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative block w-full overflow-hidden rounded-3xl bg-[#CA2851] bg-cover bg-bottom p-4 text-left text-on shadow-sm transition active:scale-[0.99]"
        // Crimson silk with its glow bottom-right; a light shade top-left keeps the number and buttons crisp.
        style={{ backgroundImage: "linear-gradient(135deg, rgba(120,10,40,.35), rgba(120,10,40,0) 60%), url(/cards/points.jpg)" }}
        aria-label={`${points} points${unused > 0 ? `, ${vouchersLabel}` : ""}. Open rewards`}
      >
        <span className="relative flex items-center justify-between gap-3">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-on/80">Your points</span>
          {place.tier.name && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/20 px-2.5 py-1 text-2xs font-bold backdrop-blur-sm">
              <span className="h-2 w-2 rounded-full ring-1 ring-white/60" style={{ backgroundColor: place.tier.color ?? "#FBFAF7" }} />
              {place.tier.name}
              {!!place.tier.discount && ` · ${Number(place.tier.discount)}% off`}
            </span>
          )}
        </span>

        {/* The number and the one action share a row. A voucher waiting is the more urgent reason to tap. */}
        <span className="relative mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="text-4xl font-semibold leading-none tracking-[-0.03em] tabular-nums">{points.toLocaleString()}</span>
          <span className={`whitespace-nowrap rounded-full bg-on px-4 py-2 text-sm font-bold text-[#CA2851] ${ready ? "shine [--shine:rgb(202_40_81_/0.18)]" : ""}`}>
            {unused > 0 ? vouchersLabel : ready ? "Redeem" : "See rewards"}
          </span>
        </span>

        {(ready || next) && (
          <span className="relative mt-3 block">
            <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
              <span className="min-w-0 truncate font-semibold">{ready ? `${ready.name} is ready` : `Next: ${next!.name}`}</span>
              {next && (
                <span className="shrink-0 rounded-full bg-black/30 px-2 py-0.5 text-xs font-semibold text-on">
                  {(next.points_cost - points).toLocaleString()} pts to {ready ? next.name : "go"}
                </span>
              )}
            </span>
            {next && (
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-black/20">
                <motion.span
                  className="block h-full rounded-full bg-[#FFE3B3]"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(pct, 3)}%` }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                />
              </span>
            )}
          </span>
        )}
      </button>

      {tierLine(place) && <p className="mt-2 px-1 text-sm text-ink-600">{tierLine(place)}</p>}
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

// "Gold until 31 Mar 2027 · earn 220 more pts to keep it", or "Earn 320 more pts to reach Silver".
function tierLine(place: Place): string | null {
  const earned = place.tier_points ?? place.points_earned ?? 0;
  const parts: string[] = [];
  if (place.tier_until && place.tier.name) {
    const until = new Date(place.tier_until).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
    parts.push(`${place.tier.name} until ${until}`);
    const keep = (place.tier.points_required ?? 0) - earned;
    if (keep > 0) parts.push(`earn ${keep.toLocaleString()} more pts to keep it`);
  }
  if (place.next_tier) {
    const off = place.next_tier.points_required - earned;
    if (off > 0) parts.push(`${parts.length ? "e" : "E"}arn ${off.toLocaleString()} more pts to reach ${place.next_tier.name}`);
  }
  return parts.length ? parts.join(" · ") : null;
}
