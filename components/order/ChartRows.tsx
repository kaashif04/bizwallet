"use client";

import type { ReactNode } from "react";
import ItemMark from "./ItemMark";
import { VegMark } from "./Veg";

export type ChartRow = {
  id: string;
  name: string;
  veg?: boolean;
  image?: string | null;
  price: ReactNode;
  lead?: string; // the rank ("1"), or nothing
  meta?: string; // after the price: "ordered 3×"
  href?: string; // a link (full load), else onOpen
  group?: string; // a column per group (rows of a group sit together), titled with it
};

// Dishes without photos: a ranked chart, three to a column, swiped sideways.
// Dense where photo cards would be mostly empty, and the rank is the point.
export default function ChartRows({
  rows,
  bleed,
  onOpen,
  onAdd,
}: {
  rows: ChartRow[];
  bleed: string; // the page's side padding, to run edge to edge: "-mx-5 px-5 scroll-px-5"
  onOpen?: (id: string) => void;
  onAdd?: (id: string) => void;
}) {
  const cols: ChartRow[][] = [];
  if (rows.some((r) => r.group)) for (const r of rows) (cols.at(-1)?.[0].group === r.group ? cols.at(-1)! : cols[cols.push([]) - 1]).push(r);
  else for (let i = 0; i < rows.length; i += 3) cols.push(rows.slice(i, i + 3));
  const thumbs = rows.some((r) => r.image);
  const row = `flex min-h-16 w-full items-center gap-3 py-2.5 pl-3.5 text-left transition active:bg-ink-50 ${onAdd ? "pr-1" : "pr-4"}`;
  return (
    <div className={`flex snap-x snap-mandatory items-start gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${bleed}`}>
      {cols.map((col, c) => (
        <div key={c} className={`shrink-0 snap-start overflow-hidden rounded-2xl bg-white shadow-sm ${cols.length > 1 ? "w-[85%]" : "w-full"}`}>
          {col[0].group && <h3 className="truncate px-3.5 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-ink-500">{col[0].group}</h3>}
          <ol className="divide-y divide-ink-100">
          {col.map((r) => {
            const body = (
              <>
                {r.lead && <span className="w-5 shrink-0 text-center text-base font-bold tabular-nums text-accent-700">{r.lead}</span>}
                {thumbs &&
                  (r.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.image} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                  ) : (
                    <ItemMark name={r.name} className="h-11 w-11 rounded-xl text-base" />
                  ))}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    {r.veg && <VegMark className="shrink-0" />}
                    <span className="truncate text-[15px] font-semibold text-ink-900">{r.name}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-ink-500">
                    {r.price}
                    {r.meta ? ` · ${r.meta}` : ""}
                  </span>
                </span>
              </>
            );
            return (
              <li key={r.id} className="flex items-center">
                {r.href ? (
                  <a href={r.href} className={row}>
                    {body}
                  </a>
                ) : (
                  <button type="button" onClick={() => onOpen?.(r.id)} className={row}>
                    {body}
                  </button>
                )}
                {onAdd && (
                  <button type="button" onClick={() => onAdd(r.id)} aria-label={`Add ${r.name}`} className="mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center transition active:scale-90">
                    <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-lg font-bold text-brand-700">
                      +
                    </span>
                  </button>
                )}
              </li>
            );
          })}
          </ol>
        </div>
      ))}
    </div>
  );
}
