import Link from "next/link";
import { cutoffLabel, dayLabel, rm, type PreorderOffer } from "@/lib/preorder";

// A pre-order offer on the store page and the order page: what, when, the price (and the
// member price, the reason to sign in), and the way in. No hooks: renders on the server too.
export default function PreorderCard({ offer, outletId }: { offer: PreorderOffer; outletId: string }) {
  const cheapest = [...offer.items].filter((i) => i.available).sort((a, b) => a.price - b.price)[0] ?? offer.items[0];
  const from = offer.items.length > 1 ? "From " : "";
  const href = `/order/p/${outletId}?preorder=${offer.id}`;
  const memberDeal = !offer.is_member && !!cheapest && cheapest.member_price < cheapest.price;
  return (
    <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-brand-100">
      <span className="flex items-center justify-between gap-3">
        {offer.label && <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">{offer.label}</span>}
        <span className="text-xs font-semibold text-ink-500">{cutoffLabel(offer.days[0].closes_at)}</span>
      </span>
      <span className="mt-2 block text-lg font-bold leading-snug text-ink-900">{offer.name}</span>
      <span className="mt-0.5 block text-sm text-ink-600">
        Pre-order for {offer.days.map((d) => dayLabel(d.date)).join(", ")}
        {offer.allow_pickup ? " · delivery or pickup" : " · delivered"}
      </span>
      {cheapest && (
        <span className="mt-2 block text-sm text-ink-700">
          {offer.is_member ? (
            <>
              {from}
              <span className="font-bold tabular-nums text-ink-900">{rm(cheapest.member_price)}</span> with your member price
            </>
          ) : (
            <>
              {from}
              <span className="font-bold tabular-nums text-ink-900">{rm(cheapest.price)}</span>
              {memberDeal && (
                <>
                  , or <span className="font-bold tabular-nums text-brand-700">{rm(cheapest.member_price)}</span> when you sign in
                </>
              )}
            </>
          )}
        </span>
      )}
      <span className="mt-3 flex flex-wrap gap-2">
        <Link href={href} className="inline-flex min-h-11 items-center rounded-full bg-brand-600 px-5 text-sm font-bold text-on shadow-sm transition active:scale-95">
          Pre-order ›
        </Link>
        {memberDeal && (
          // Signed in, they land on the pre-order with the member price.
          <Link href={`/login?redirect=${encodeURIComponent(href)}`} className="inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-bold text-brand-700 ring-1 ring-brand-200 transition active:scale-95">
            Sign in
          </Link>
        )}
      </span>
    </div>
  );
}
