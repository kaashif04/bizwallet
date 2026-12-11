import Link from "next/link";
import { cutoffRule, dayLabel, deliveryLine, offerImage, rm, type PreorderOffer } from "@/lib/preorder";

// A pre-order offer on the store page and the order page, the way delivery apps show a deal:
// one picture with the offer on its calm left side, one price, one button.
// No hooks: renders on the server too. `first`: the top card loads its picture eagerly.
export default function PreorderCard({ offer, outletId, first = true }: { offer: PreorderOffer; outletId: string; first?: boolean }) {
  const items = offer.items.filter((i) => i.available);
  const cheapest = [...(items.length ? items : offer.items)].sort((a, b) => a.price - b.price)[0];
  const from = offer.items.length > 1 ? "From " : "";
  const href = `/order/p/${outletId}?preorder=${offer.id}`;
  const memberDeal = !offer.is_member && !!cheapest && cheapest.member_price < cheapest.price;
  const days = offer.days.map((d) => dayLabel(d.date).replace(/ /g, "\u00a0")); // keep "Sat 2 Jan" on one line
  return (
    <div data-preorder-card className="fade-up overflow-hidden rounded-[1.25rem] bg-white">
      <OfferPicture src={offerImage(offer)} eager={first} className="aspect-video min-h-[12.5rem]">
        <div className="absolute inset-y-0 left-0 flex w-[72%] flex-col justify-end p-5">
          {offer.label && <p className="text-[13px] font-semibold text-on/85">{offer.label}</p>}
          <h3 className="mt-0.5 text-[1.375rem] font-bold leading-tight tracking-[-0.02em] text-on">{offer.name}</h3>
          <p className="mt-1 line-clamp-2 text-[13px] font-medium text-on/90">
            {days.length > 3 ? `${days.slice(0, 3).join("\u00a0· ")} +${days.length - 3} more` : days.join("\u00a0· ")}
          </p>
          {cheapest && (
            <>
              <p className="mt-3 text-[1.625rem] font-bold leading-none tabular-nums text-on">
                {from}
                {rm(offer.is_member ? cheapest.member_price : cheapest.price)}
              </p>
              {(memberDeal || offer.is_member) && (
                <p className="mt-1.5 text-[13px] text-on/90">{offer.is_member ? "Your member price" : `${rm(cheapest.member_price)} when you sign in`}</p>
              )}
            </>
          )}
        </div>
      </OfferPicture>
      <div className="p-5 pt-4">
        <Link
          href={href}
          className="flex min-h-12 w-full items-center justify-center rounded-full bg-brand-600 px-5 text-base font-bold text-on transition duration-200 motion-safe:active:scale-[0.98]"
        >
          Pre-order
        </Link>
        {memberDeal && (
          // Signed in, they land on the pre-order with the member price.
          <Link href={`/login?redirect=${encodeURIComponent(href)}`} className="flex min-h-11 items-center justify-center text-[15px] font-semibold text-ink-700 underline decoration-ink-300 underline-offset-4">
            Sign in for member price
          </Link>
        )}
        <p className={`${memberDeal ? "mt-1" : "mt-4"} text-[13px] text-ink-500`}>
          {deliveryLine(offer)} · {cutoffRule(offer)}
        </p>
      </div>
    </div>
  );
}

// The offer's banner (a wide food photo with calm space on the left), else its first dish
// photo, under a scrim over the left and bottom so white text on it reads (4.5:1); no photo at
// all: the brand gradient with a dish drawn on it, so it still looks finished. The box has its
// size before the picture arrives (no jump) and a solid placeholder while it loads.
// scrim: "text" for white text on the left and bottom; "light" for a dish photo with no text.
export function OfferPicture({
  src,
  className = "",
  eager = false,
  scrim = "text",
  children,
}: {
  src: string | null;
  className?: string;
  eager?: boolean;
  scrim?: "text" | "light";
  children?: React.ReactNode;
}) {
  return (
    <div className={`relative overflow-hidden ${src ? "bg-[#1f2a24]" : "bg-marple-card"} ${className}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          decoding="async"
          // Narrow phones keep the dishes (the right side) in view.
          className="absolute inset-0 h-full w-full object-cover object-right"
        />
      ) : (
        <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute right-[8%] top-1/2 h-[46%] -translate-y-1/2 text-on/80" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 36h48a24 24 0 0 1-48 0Z" />
          <path d="M4 36h56M26 20c0-4 4-4 4-8M34 22c0-4 4-4 4-8" />
        </svg>
      )}
      {scrim === "text" ? (
        <>
          <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
        </>
      ) : (
        <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />
      )}
      {children}
    </div>
  );
}
