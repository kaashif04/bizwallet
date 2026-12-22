"use client";

import Link from "next/link";
import type { Banner } from "@/lib/guest-order";
import { clock, windowState } from "@/lib/hours";
import { offerImage, rm, shortDates, type PreorderOffer } from "@/lib/preorder";
import { useKlMinutes } from "@/lib/use-kl-minutes";

// What's on, in slim rows above the dishes: pre-orders, then happy hours while they're running.
// The big cards and the all-day banners are on the store home.
export default function OfferRows({
  preorders,
  banners,
  outletId,
  table,
  code,
}: {
  preorders: PreorderOffer[];
  banners: Banner[];
  outletId: string;
  table: boolean;
  code: "auto" | "signin" | "counter" | null; // what the cart does with a promo code; null = not known yet
}) {
  const now = useKlMinutes();
  const state = (b: Banner) => windowState(b.show_from, b.show_until, now);
  const on = banners.filter((b) => b.show_from && b.show_until && state(b) === "on");
  const shown = table ? on : on.slice(0, 2);
  const more = !table && shown.length > 0 && banners.filter((b) => state(b) !== "over").length > shown.length;
  if (!preorders.length && !shown.length) return null;
  return (
    <section aria-label="Offers" className="overflow-hidden rounded-3xl bg-white shadow-sm">
      <ul className="divide-y divide-ink-100">
        {preorders.map((o) => {
          const items = o.items.some((i) => i.available) ? o.items.filter((i) => i.available) : o.items;
          const price = Math.min(...items.map((i) => (o.is_member ? i.member_price : i.price)));
          return (
            <li key={o.id}>
              <Link href={`/order/p/${outletId}?preorder=${o.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors active:bg-brand-50">
                <Thumb src={offerImage(o)} />
                {/* Narrow phones: the pill drops under the words instead of squeezing them. */}
                <span className="flex min-w-0 flex-1 flex-col items-start gap-2 min-[360px]:flex-row min-[360px]:items-center min-[360px]:gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold leading-snug text-ink-900">{o.name}</span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-ink-600">
                      Delivery {shortDates(o.days.map((d) => d.date))}
                      {items.length > 0 && (
                        <>
                          {", "}
                          <span className="whitespace-nowrap font-semibold tabular-nums text-ink-900">
                            {o.items.length > 1 ? "from " : ""}
                            {rm(price)}
                          </span>
                        </>
                      )}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-brand-600 px-4 py-2 text-[13px] font-bold leading-5 text-on">Pre-order</span>
                </span>
              </Link>
            </li>
          );
        })}
        {shown.map((b) => (
          <li key={b.id} className="flex items-center gap-3 px-4 py-3">
            <Thumb src={b.image_url} />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-bold leading-snug text-ink-900">{b.title}</p>
              <p className="mt-0.5 text-[13px] font-semibold leading-snug text-mint-700">On now till {clock(b.show_until!)}</p>
              {b.promo_code && code && <CodeLine code={b.promo_code} how={code} />}
            </div>
          </li>
        ))}
      </ul>
      {more && (
        <Link href={`/s/${outletId}`} className="flex min-h-11 items-center justify-center border-t border-ink-100 px-4 text-[13px] font-bold text-brand-700 active:bg-brand-50">
          See all offers
        </Link>
      )}
    </section>
  );
}

function CodeLine({ code, how }: { code: string; how: "auto" | "signin" | "counter" }) {
  const c = <span className="font-bold text-ink-900">{code}</span>;
  if (how === "signin")
    return (
      <button
        type="button"
        onClick={() => window.location.assign(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`)}
        // 44px to tap, one line of text to look at.
        className="-my-2.5 min-h-11 text-left text-[13px] leading-snug text-ink-600"
      >
        <span className="font-semibold text-brand-700 underline underline-offset-4">Sign in</span> to use {c}
      </button>
    );
  return (
    <p className="mt-0.5 text-[13px] leading-snug text-ink-600">
      {how === "auto" ? <>{c} comes off at checkout if your order qualifies</> : <>Tell staff {c} when you pay</>}
    </p>
  );
}

function Thumb({ src }: { src: string | null }) {
  return (
    <span className={`h-[52px] w-[52px] shrink-0 overflow-hidden rounded-xl ${src ? "bg-ink-100" : "bg-marple-card"}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="" decoding="async" className="h-full w-full object-cover object-right" />}
    </span>
  );
}
