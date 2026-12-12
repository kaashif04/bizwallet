import { currencySymbol } from "@/lib/format";

// A dish's price; during a menu deal, the normal price struck out and what you save ("Save RM5").
export default function Price({
  price,
  regular,
  currency = "MYR",
  className = "",
  tag = true,
  members,
}: {
  price: number;
  regular?: number | null;
  currency?: string;
  className?: string;
  tag?: boolean;
  members?: number | null; // members-only deal, shown to people not signed in
}) {
  const sym = currencySymbol(currency);
  const deal = regular != null && regular > price;
  const off = deal ? regular - price : 0;
  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-1.5 ${className}`}>
      <span className={deal ? "text-brand-700" : undefined}>
        {sym}
        {price.toFixed(2)}
      </span>
      {deal && (
        <>
          <Was>
            {sym}
            {regular.toFixed(2)}
          </Was>
          {tag && (
            <span className="self-center whitespace-nowrap rounded-full bg-brand-600 px-2 py-0.5 text-2xs font-bold text-on">
              Save {sym}
              {Number.isInteger(Math.round(off * 100) / 100) ? off.toFixed(0) : off.toFixed(2)}
            </span>
          )}
        </>
      )}
      {members != null && (
        <span className="self-center whitespace-nowrap rounded-full bg-accent-50 px-2 py-0.5 text-2xs font-bold text-accent-700">
          Members {sym}
          {members.toFixed(2)}
        </span>
      )}
    </span>
  );
}

// A struck "was" price, the same everywhere: at least 13px, ink-500 (5.6:1 on cards, 5.8:1 in
// dark mode), read out as "was RM 123.75". `color` swaps the grey, e.g. light text on a photo.
export function Was({ children, color = "text-ink-500", className = "" }: { children: React.ReactNode; color?: string; className?: string }) {
  return (
    <s className={`relative whitespace-nowrap text-[length:max(13px,0.85em)] font-medium ${color} ${className}`}>
      <span className="sr-only">was </span>
      {children}
    </s>
  );
}
