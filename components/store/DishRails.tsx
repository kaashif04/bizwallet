"use client";

import ItemMark from "@/components/order/ItemMark";
import ChartRows from "@/components/order/ChartRows";
import Price from "@/components/order/Price";
import { SectionTitle } from "@/components/customer/ui";
import { VegMark, VegToggle, useVegOnly } from "@/components/order/Veg";

export type Dish = { id: string; name: string; price: number; regular_price?: number | null; image_url: string | null; times?: number; is_vegetarian?: boolean };

// "Your usuals" and "Popular here" on the restaurant's home, with the same
// Vegetarian only switch as the menu (shared on this phone).
export default function DishRails({ mine, popular, href }: { mine: Dish[]; popular: Dish[]; href: string | null }) {
  const [vegOnly, setVegOnly] = useVegOnly();
  const hasVeg = [...mine, ...popular].some((d) => d.is_vegetarian);
  const pick = (list: Dish[]) => (vegOnly && hasVeg ? list.filter((d) => d.is_vegetarian) : list);
  const usual = pick(mine);
  const pop = pick(popular);
  if (!mine.length && !popular.length) return null;

  return (
    <>
      {/* Tucked against the rails it filters, not floating between sections */}
      {hasVeg && (
        <div className="-mb-4">
          <VegToggle on={vegOnly} onChange={setVegOnly} />
        </div>
      )}
      {usual.length > 0 && <DishRail title="Your usuals" dishes={usual} href={href} mine />}
      {pop.length > 0 && <DishRail title="Popular here" dishes={pop} href={href} />}
    </>
  );
}

function DishRail({ title, dishes, href, mine }: { title: string; dishes: Dish[]; href: string | null; mine?: boolean }) {
  // Same rule as the menu: photos lead where there are photos. Without them a big
  // letter square says nothing, so the rail becomes a ranked chart.
  const photos = dishes.filter((d) => d.image_url).length * 2 >= dishes.length;
  return (
    <section>
      <SectionTitle href={href ?? undefined} action="See menu">
        {title}
      </SectionTitle>
      {!photos ? (
        <ChartRows
          bleed="-mx-4 px-4 scroll-px-4"
          rows={dishes.map((d, i) => ({
            id: d.id,
            name: d.name,
            veg: d.is_vegetarian,
            image: d.image_url,
            lead: mine ? undefined : String(i + 1),
            meta: mine && d.times && d.times > 1 ? `ordered ${d.times}×` : undefined,
            price: <Price price={Number(d.price)} regular={d.regular_price == null ? null : Number(d.regular_price)} tag={false} />,
            href: href ? `${href}?item=${d.id}` : undefined,
          }))}
        />
      ) : (
        <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 pb-1 [scrollbar-width:none]">
          {dishes.map((d) => {
            const card = (
              <>
                {d.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={d.image_url} alt="" className="aspect-square w-full rounded-2xl object-cover" loading="lazy" />
                ) : (
                  <ItemMark name={d.name} className="aspect-square w-full rounded-2xl text-3xl" />
                )}
                <span className="mt-2 block line-clamp-2 text-sm font-bold leading-snug text-ink-900">
                  {d.is_vegetarian && <VegMark className="mr-1" />}
                  {d.name}
                </span>
                <span className="block text-xs text-ink-500">
                  <Price price={Number(d.price)} regular={d.regular_price == null ? null : Number(d.regular_price)} tag={false} />
                  {mine && d.times && d.times > 1 ? ` · ordered ${d.times}×` : ""}
                </span>
              </>
            );
            return (
              <li key={d.id} className="w-32 shrink-0 snap-start">
                {href ? (
                  // A full load, like the Deals cards: the menu reads ?item= on mount.
                  <a href={`${href}?item=${d.id}`} className="block h-full transition active:scale-[0.97]">
                    {card}
                  </a>
                ) : (
                  card
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
