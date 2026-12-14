import Link from "next/link";
import { cutoffRule, dayLabel, deliveryLine, offerImage, rm, savePct, type PreorderItem, type PreorderOffer } from "@/lib/preorder";
import { Was } from "./Price";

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
      <OfferPicture src={offerImage(offer)} eager={first} className="flex min-h-[12.5rem] flex-col">
        {/* Words on the calm left 72%; the price and its pills may run wider. 16:9, taller only
            when the words need it (a narrow phone): the box grows rather than cutting them. */}
        <div className="relative flex aspect-video w-full flex-1 flex-col justify-end p-5">
          {offer.label && <p className="max-w-[72%] text-[13px] font-semibold text-on/85">{offer.label}</p>}
          <h3 className="mt-0.5 max-w-[72%] text-[1.375rem] font-bold leading-tight tracking-[-0.02em] text-on">{offer.name}</h3>
          <p className="mt-1 line-clamp-2 max-w-[72%] text-[13px] font-medium text-on/90">
            {days.length > 3 ? `${days.slice(0, 3).join("\u00a0· ")} +${days.length - 3} more` : days.join("\u00a0· ")}
          </p>
          {cheapest && <OfferPrice item={cheapest} member={offer.is_member} from={from} size="text-[1.625rem]" onPhoto className="mt-3" />}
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

// An offer price the way delivery apps show a deal: the price you pay big, the normal price
// struck out beside it, then "Save 15%" and the member pill ("RM 99.00 for members" signed
// out, "Member price" signed in). `onPhoto`: light text for the card's picture.
export function OfferPrice({ item, member, from = "", size, onPhoto = false, className = "" }: { item: PreorderItem; member: boolean; from?: string; size: string; onPhoto?: boolean; className?: string }) {
  const shown = member ? item.member_price : item.price;
  const pct = savePct(Number(item.list_price), shown);
  return (
    <div className={className}>
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={`${size} font-bold leading-none tabular-nums ${onPhoto ? "text-on" : "text-ink-900"}`}>
          {from}
          {rm(shown)}
        </span>
        {pct > 0 && <Was color={onPhoto ? "text-on/80" : "text-ink-500"}>{rm(Number(item.list_price))}</Was>}
      </p>
      <p className="flex flex-wrap gap-1.5 empty:hidden">
        {pct > 0 && <span className="mt-1.5 whitespace-nowrap rounded-full bg-mint-100 px-2.5 py-0.5 text-[13px] font-bold text-mint-700">Save {pct}%</span>}
        {member ? <MemberPill>Member price</MemberPill> : item.member_price < item.price && <MemberPill>{rm(item.member_price)} for members</MemberPill>}
      </p>
    </div>
  );
}

function MemberPill({ children }: { children: React.ReactNode }) {
  return <span className="mt-1.5 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-[13px] font-semibold text-amber-800">{children}</span>;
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
    <div className={`relative w-full overflow-hidden ${src ? "bg-[#1f2a24]" : "bg-marple-card"} ${className}`}>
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
        <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute right-[6%] top-[38%] h-[40%] -translate-y-1/2 text-on/50" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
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
