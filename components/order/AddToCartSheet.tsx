"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { pickSummary, type MenuItem, type VariantSelection } from "@/lib/order-types";
import { isBungkus, type VariantGroup } from "@/lib/menu-variants";
import { currencySymbol } from "@/lib/format";
import { useCart } from "./cart-context";
import DishNote from "./DishNote";
import ItemMark from "./ItemMark";
import Price from "./Price";
import { VegMark } from "./Veg";
import { useSheet } from "./useSheet";

// Owner defaults first. One page of choices pre-picks the first required option
// (fewest taps); the step-by-step builder asks instead, like a kiosk.
function defaultSelection(groups: VariantGroup[], ask: boolean, packed = false): Record<string, string[]> {
  return Object.fromEntries(
    groups.map((g) => {
      if (packed && isBungkus(g) && g.options[0]) return [g.id, [g.options[0].id]];
      const defaults = g.options.filter((o) => o.isDefault).map((o) => o.id);
      if (defaults.length) return [g.id, defaults];
      return [g.id, !ask && g.selectionType === "single" && g.required && g.options[0] ? [g.options[0].id] : []];
    })
  );
}

// "Choice of style" -> "Choose style"; "Essentials · pick 2" -> "Choose essentials" (the count is said elsewhere)
const choose = (label: string) => {
  const rest = label.replace(/^(choice of|choose( your)?)\s+/i, "").replace(/\s*[·:,-]\s*(pick|choose)\s+(any\s+)?\d+\s*$/i, "");
  return `Choose ${rest.charAt(0).toLowerCase()}${rest.slice(1)}`;
};

const isSet = (groups: VariantGroup[]) => groups.filter((g) => g.required).length >= 2;

// Groups that take more than one pick take the same option more than once (2× Fish Ball).
const repeats = (g: VariantGroup) => g.selectionType === "multiple";
// Picks a required group needs (BizPos: at least min_select, and at least 1).
const need = (g: VariantGroup) => (g.required ? Math.max(g.minSelect ?? 0, 1) : 0);
// "Pick 8" sets count up: "5 of 8".
const counted = (g: VariantGroup) => !!g.maxSelect && g.maxSelect > 1 && g.minSelect === g.maxSelect;

const needLabel = (g: VariantGroup, n: number) =>
  counted(g)
    ? `${n} of ${g.maxSelect}`
    : g.required
      ? g.selectionType === "multiple" ? (need(g) > 1 ? `Pick at least ${need(g)}` : "Pick at least 1") : "Required"
      : g.maxSelect && g.maxSelect > 1 ? `Up to ${g.maxSelect}` : "Optional";

export default function AddToCartSheet({
  item: dish,
  groupsByItem,
  currency,
  packed = false,
  onClose,
}: {
  item: MenuItem;
  groupsByItem: Record<string, VariantGroup[]>;
  currency: string;
  /** Pickup or delivery: Bungkus is picked for them. */
  packed?: boolean;
  onClose: () => void;
}) {
  const cart = useCart();
  const sym = currencySymbol(currency);
  const drag = useDragControls();
  useSheet(onClose);
  // A store's combo ("make it a meal") is optional: `item` is the dish or the combo picked.
  const [item, setItem] = useState(dish);
  const groups = groupsByItem[item.id] ?? [];
  // A set (two or more must-picks: dish, side, drink…): one step at a time. A drink with one
  // must-pick (hot or iced) and a few extras (less sugar, less ice) stays on one page.
  const stepped = isSet(groups);
  const [sel, setSel] = useState<Record<string, string[]>>(() => defaultSelection(groups, groups.length >= 2, packed));
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);

  // A dish with no choices already in the cart (quick-added with +): the sheet edits that line.
  const lineOf = (it: MenuItem) =>
    groupsByItem[it.id]?.length ? undefined : cart.lines.find((l) => l.item.id === it.id && !l.selections.length);
  const inCart = lineOf(item);

  function pickVersion(to: MenuItem) {
    const g = groupsByItem[to.id] ?? [];
    setQty(lineOf(to)?.quantity ?? 1);
    setItem(to);
    setSel(defaultSelection(g, g.length >= 2, packed));
    setStep(0);
  }
  const versions = dish.combos?.length ? [{ ...dish, combos: undefined }, ...dish.combos] : null;
  const versionPicker = versions && (
    <div role="radiogroup" aria-label="Just the dish or a combo" className="mt-4 grid grid-cols-2 gap-2.5">
      {versions.map((v) => (
        <button
          key={v.id}
          type="button"
          role="radio"
          aria-checked={v.id === item.id}
          onClick={() => pickVersion(v)}
          className={`rounded-2xl border-2 p-3 text-left transition active:scale-[0.97] ${
            v.id === item.id ? "border-brand-500 bg-brand-50" : "border-ink-100 bg-white"
          }`}
        >
          <span className="block text-[15px] font-semibold leading-snug text-ink-900">{v.comboOf ? v.name : "Just the dish"}</span>
          {/* A set reads as the step up from the dish ("+RM4.50"), the way counters sell it. */}
          {v.comboOf && v.price > dish.price ? (
            <span className="mt-1 block text-sm font-bold text-brand-700">
              +{currencySymbol(currency)}
              {(v.price - dish.price).toFixed(2)}
            </span>
          ) : (
            <Price price={v.price} regular={v.regularPrice} currency={currency} tag={false} className="mt-1 text-sm font-bold text-ink-700" />
          )}
        </button>
      ))}
    </div>
  );

  const [qty, setQty] = useState(() => lineOf(dish)?.quantity ?? 1);
  const [note, setNote] = useState(() => lineOf(dish)?.note ?? "");
  const noteField = <DishNote value={note} onChange={setNote} name={dish.name} className="mt-4" />;
  const groupRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const scroller = useRef<HTMLDivElement>(null);
  const advance = useRef<number>();
  const [shakeId, setShakeId] = useState<string | null>(null);
  useEffect(() => () => window.clearTimeout(advance.current), []);

  const last = step === groups.length - 1;
  const current = groups[step];
  const picked = (g: VariantGroup) => sel[g.id]?.length ?? 0;
  const timesPicked = (g: VariantGroup, id: string) => (sel[g.id] ?? []).filter((x) => x === id).length;
  const full = (g: VariantGroup) => repeats(g) && g.maxSelect != null && picked(g) >= g.maxSelect;
  const isMet = (g: VariantGroup) => picked(g) >= need(g);

  function go(to: number) {
    window.clearTimeout(advance.current);
    setDir(to > step ? 1 : -1);
    setStep(to);
    scroller.current?.scrollTo({ top: 0 });
  }

  function toggleOption(group: VariantGroup, optionId: string) {
    if (packed && isBungkus(group)) return; // always packed for pickup and delivery
    if (!repeats(group)) {
      // An extra (less sugar) taps off again.
      if (!group.required && sel[group.id]?.[0] === optionId) {
        setSel((prev) => ({ ...prev, [group.id]: [] }));
        return;
      }
      setSel((prev) => ({ ...prev, [group.id]: [optionId] }));
      // A single pick answers the step: move on, with a beat to see the tick.
      if (stepped && !last) {
        window.clearTimeout(advance.current);
        advance.current = window.setTimeout(() => go(step + 1), 280);
      }
      return;
    }
    // Each tap adds one, up to the group's max.
    if (full(group)) return shake(group);
    setSel((prev) => ({ ...prev, [group.id]: [...(prev[group.id] ?? []), optionId] }));
    // That pick filled the group: on to the next choice.
    if (stepped && !last && group.maxSelect != null && picked(group) + 1 >= group.maxSelect) {
      window.clearTimeout(advance.current);
      advance.current = window.setTimeout(() => go(step + 1), 450);
    }
  }

  function removeOne(group: VariantGroup, optionId: string) {
    window.clearTimeout(advance.current);
    setSel((prev) => {
      const list = [...(prev[group.id] ?? [])];
      list.splice(list.lastIndexOf(optionId), 1);
      return { ...prev, [group.id]: list };
    });
  }

  const selections: VariantSelection[] = useMemo(() => {
    const out: VariantSelection[] = [];
    for (const g of groups) {
      for (const id of sel[g.id] ?? []) {
        const opt = g.options.find((o) => o.id === id);
        if (!opt) continue;
        out.push({
          modifierId: opt.id,
          group: g.label,
          option: opt.label,
          priceDelta: opt.priceDelta ?? 0,
        });
      }
    }
    return out;
  }, [groups, sel]);

  const unit = item.price + selections.reduce((s, v) => s + v.priceDelta, 0);
  const total = unit * qty;

  const unmetGroup = groups.find((g) => !isMet(g));
  // "Choose essentials", or once started on a pick-8, "3 more to pick".
  // In the step-by-step builder the heading already names the group, so the button only counts.
  const stillToPick = (g: VariantGroup) =>
    picked(g) > 0 && need(g) > 1 ? `${need(g) - picked(g)} more to pick` : stepped ? (need(g) > 1 ? `Pick ${need(g)}` : "Pick 1") : choose(g.label);

  function shake(g: VariantGroup) {
    setShakeId(g.id);
    window.setTimeout(() => setShakeId(null), 600);
  }

  function handleAddClick() {
    if (unmetGroup) {
      if (stepped) {
        go(groups.indexOf(unmetGroup));
      } else {
        groupRefs.current[unmetGroup.id]?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      shake(unmetGroup);
      return;
    }
    if (!inCart) cart.add(item, qty, selections, note);
    else if (!qty) cart.remove(inCart.lineId);
    else {
      if (qty !== inCart.quantity) cart.add(item, qty - inCart.quantity, [], inCart.note); // merges into the line
      if ((inCart.note ?? "") !== note.trim()) cart.setNote(inCart.lineId, note);
    }
    navigator.vibrate?.(12);
    onClose();
  }

  const money = (n: number) => `${sym}${n.toFixed(2)}`;
  const totalTag = (
    <motion.span key={total.toFixed(2)} className="shrink-0 tabular-nums" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
      {money(total)}
    </motion.span>
  );

  // Big photo (edge to edge) on the first look; later steps keep a small one.
  const hero = item.imageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={item.imageUrl} alt={dish.name} decoding="async" className="-mx-5 aspect-[4/3] max-h-[38dvh] w-[calc(100%+2.5rem)] max-w-none bg-slate-100 object-cover" />
  ) : null;
  const title = (
    <h2 id="dish-title" className="text-2xl leading-tight text-slate-900">
      {item.vegetarian && <VegMark className="mr-2 align-[3px]" />}
      {dish.name}
    </h2>
  );

  return (
    <>
      <motion.div
        className="fixed inset-0 z-40 bg-black/50"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />

      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dish-title"
        className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] max-w-md flex-col overflow-hidden rounded-t-sheet bg-white shadow-sheet"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 34, stiffness: 380 }}
        drag="y"
        dragListener={false}
        dragControls={drag}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 100 || info.velocity.y > 500) onClose();
        }}
      >
        {/* Drag handle + close: the only drag target, so option lists scroll freely. */}
        <div
          className="absolute inset-x-0 top-0 z-10 flex touch-none justify-center pb-2 pt-3"
          onPointerDown={(e) => drag.start(e)}
        >
          <span className={`h-1.5 w-12 rounded-full ${hero && (!stepped || step === 0) ? "bg-white/80 shadow-sm" : "bg-slate-200"}`} />
          <button
            type="button"
            onClick={onClose}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Close"
            className="absolute right-3 top-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-700 shadow-sm transition hover:bg-slate-200 active:scale-90"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>

        <div ref={scroller} className={`flex-1 overflow-y-auto overscroll-contain px-5 pb-4 ${hero && (!stepped || step === 0) ? "" : "pt-12"}`}>
          {!stepped ? (
            <>
              {hero}
              <div className="flex items-start gap-3 pr-10 pt-4">
                {!item.imageUrl && <ItemMark name={dish.name} className="h-14 w-14 shrink-0 rounded-2xl text-2xl" />}
                <div className="min-w-0 flex-1">
                  {title}
                  {item.description && <p className="mt-1 text-sm text-slate-600">{item.description}</p>}
                  <Price price={item.price} regular={item.regularPrice} members={item.membersPrice} currency={currency} className="mt-1.5 text-base font-bold text-slate-900" />
                  {item.membersPrice != null && <MembersSignIn />}
                </div>
              </div>

              {versionPicker}
              {groups.map((g) => (
                <motion.div
                  key={g.id}
                  ref={(el) => {
                    groupRefs.current[g.id] = el;
                  }}
                  className="mt-6"
                  animate={shakeId === g.id ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
                  transition={{ duration: 0.4 }}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="font-bold text-ink-900">{g.label}</h3>
                    <NeedPill g={g} n={picked(g)} alert={shakeId === g.id} />
                  </div>
                  <div role={repeats(g) ? undefined : "radiogroup"} aria-label={repeats(g) ? undefined : g.label} className={repeats(g) ? "space-y-2" : "grid grid-cols-2 gap-2"}>
                    {g.options.map((o) => (
                      <OptionRow
                        key={o.id}
                        group={g}
                        label={o.label}
                        price={o.priceDelta ? `+${money(o.priceDelta)}` : null}
                        count={timesPicked(g, o.id)}
                        dim={full(g)}
                        onToggle={() => toggleOption(g, o.id)}
                        onRemove={() => removeOne(g, o.id)}
                      />
                    ))}
                  </div>
                </motion.div>
              ))}
              {noteField}
            </>
          ) : (
            <>
              {step === 0 ? (
                <>
                  {hero}
                  <div className="flex items-start gap-3 pr-10 pt-4">
                    {!item.imageUrl && <ItemMark name={dish.name} className="h-14 w-14 shrink-0 rounded-2xl text-2xl" />}
                    <div className="min-w-0 flex-1">
                      {title}
                      {item.description && <p className="mt-1 text-sm text-slate-600">{item.description}</p>}
                      <Price price={item.price} regular={item.regularPrice} members={item.membersPrice} currency={currency} className="mt-1.5 text-base font-bold text-slate-900" />
                  {item.membersPrice != null && <MembersSignIn />}
                    </div>
                  </div>
                  {versionPicker}
                </>
              ) : (
                // Later steps: the dish and what's been picked so far, small.
                <div className="flex items-center gap-3 pr-10">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl bg-slate-100 object-cover" />
                  ) : (
                    <ItemMark name={dish.name} className="h-12 w-12 shrink-0 rounded-xl text-xl" />
                  )}
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-[15px] font-bold leading-snug text-slate-900">{dish.name}</p>
                    <p className="truncate text-xs text-ink-500">{pickSummary(selections) || money(item.price)}</p>
                  </div>
                </div>
              )}

              {/* Progress: one segment per choice */}
              <div className="mt-5" aria-hidden="true">
                <div className="flex gap-1.5">
                  {groups.map((g, i) => (
                    <button
                      key={g.id}
                      type="button"
                      tabIndex={-1}
                      onClick={() => i < step && go(i)}
                      className={`h-1.5 flex-1 rounded-full transition-colors ${i < step ? "bg-brand-600" : i === step ? "bg-brand-400" : "bg-ink-100"}`}
                    />
                  ))}
                </div>
              </div>

              <AnimatePresence mode="wait" initial={false} custom={dir}>
                <motion.section
                  key={current.id}
                  custom={dir}
                  initial={{ opacity: 0, x: dir * 40 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: dir * -40 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  aria-label={`Step ${step + 1} of ${groups.length}: ${current.label}`}
                >
                  <motion.div
                    className="mt-4 flex items-end justify-between gap-3"
                    animate={shakeId === current.id ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
                    transition={{ duration: 0.4 }}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink-500">
                        Step {step + 1} of {groups.length}
                      </p>
                      <h3 className="mt-0.5 text-xl font-bold leading-tight text-ink-900">{current.label}</h3>
                    </div>
                    <NeedPill g={current} n={picked(current)} alert={shakeId === current.id} />
                  </motion.div>

                  <div role={repeats(current) ? "group" : "radiogroup"} aria-label={current.label} className="mt-3 grid grid-cols-2 gap-2.5">
                    {current.options.map((o) => {
                      const n = timesPicked(current, o.id);
                      const on = n > 0;
                      const multi = repeats(current);
                      return (
                        <div key={o.id} className={`relative transition-opacity ${!on && full(current) ? "opacity-50" : ""}`}>
                          <button
                            type="button"
                            {...(multi ? { "aria-label": `${o.label}${on ? `, ${n} picked` : ""}` } : { role: "radio", "aria-checked": on })}
                            onClick={() => toggleOption(current, o.id)}
                            className={`flex w-full flex-col justify-center rounded-2xl border-2 p-3 text-left transition active:scale-[0.97] ${
                              on ? "border-brand-500 bg-brand-50" : "border-ink-100 bg-white"
                            } ${multi ? "min-h-[5.75rem] pr-11" : "min-h-[4rem]"}`}
                          >
                            <span className={`${multi ? "" : "pr-7 "}text-[15px] font-semibold leading-snug text-ink-900`}>{o.label}</span>
                            {!!o.priceDelta && <span className="mt-1 text-sm font-bold text-ink-700">+{money(o.priceDelta)}</span>}
                            <AnimatePresence>
                              {on && (
                                <motion.span
                                  key={multi ? n : "tick"}
                                  initial={{ scale: 0 }}
                                  animate={{ scale: 1 }}
                                  exit={{ scale: 0 }}
                                  transition={{ type: "spring", stiffness: 500, damping: 28 }}
                                  className="absolute right-2.5 top-2.5 flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-brand-600 px-1.5 text-xs font-bold text-on"
                                  aria-hidden="true"
                                >
                                  {multi ? (
                                    `${n}×`
                                  ) : (
                                    <svg viewBox="0 0 12 10" className="h-2.5 w-3 fill-none stroke-current" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                                      <path d="M1 5l3.5 3.5L11 1.5" />
                                    </svg>
                                  )}
                                </motion.span>
                              )}
                            </AnimatePresence>
                          </button>
                          {multi && on && (
                            <button
                              type="button"
                              onClick={() => removeOne(current, o.id)}
                              aria-label={`Remove one ${o.label}`}
                              className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-white text-lg font-bold leading-none text-brand-700 shadow-sm ring-1 ring-brand-200 transition active:scale-90"
                            >
                              −
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </motion.section>
              </AnimatePresence>
              {last && noteField}
            </>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-slate-100 bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          {stepped && step > 0 && (
            <button
              type="button"
              onClick={() => go(step - 1)}
              aria-label="Back"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-800 transition active:scale-90"
            >
              <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
                <path d="M10 3L5 8l5 5" />
              </svg>
            </button>
          )}

          {stepped && !last ? (
            <button
              type="button"
              onClick={() => (isMet(current) ? go(step + 1) : shake(current))}
              className={`flex h-12 min-w-0 flex-1 items-center justify-between gap-3 rounded-full px-5 text-[15px] font-bold transition active:scale-[0.97] ${
                isMet(current) ? "bg-brand-600 text-on shadow-sm hover:brightness-95" : "bg-slate-100 text-slate-600"
              }`}
            >
              <span className="min-w-0 truncate">
                {!isMet(current) ? stillToPick(current) : picked(current) === 0 ? "Skip" : "Next"}
              </span>
              {totalTag}
            </button>
          ) : (
            <>
              {!stepped && (
                <div className="flex items-center gap-1 rounded-full bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(inCart ? 0 : 1, q - 1))}
                    disabled={qty <= (inCart ? 0 : 1)}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-xl font-bold text-slate-800 shadow-sm transition active:scale-90 disabled:opacity-40"
                    aria-label="Decrease quantity"
                  >
                    −
                  </button>
                  <span className="w-7 text-center text-base font-bold" aria-live="polite">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(50, q + 1))}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-xl font-bold text-slate-800 shadow-sm transition active:scale-90"
                    aria-label="Increase quantity"
                  >
                    +
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleAddClick}
                className={`flex h-12 min-w-0 flex-1 items-center justify-between gap-3 rounded-full px-5 text-[15px] font-bold transition active:scale-[0.97] ${
                  unmetGroup ? "bg-slate-100 text-slate-600" : "bg-brand-600 text-on shadow-sm hover:brightness-95"
                }`}
              >
                <span className="min-w-0 truncate">
                  {unmetGroup ? stillToPick(unmetGroup) : !inCart ? "Add" : !qty ? "Remove" : qty === inCart.quantity ? "Done" : "Update"}
                </span>
                {qty > 0 && totalTag}
              </button>
            </>
          )}
        </div>
      </motion.div>
    </>
  );
}

function NeedPill({ g, n, alert }: { g: VariantGroup; n: number; alert: boolean }) {
  const done = counted(g) && n >= g.maxSelect!;
  return (
    <span
      aria-live={counted(g) ? "polite" : undefined}
      className={`shrink-0 rounded-full px-2 py-0.5 text-2xs font-bold tabular-nums transition-colors ${
        alert ? "bg-rose-50 text-rose-700" : done ? "bg-emerald-50 text-emerald-700" : g.required ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-600"
      }`}
    >
      {needLabel(g, n)}
    </span>
  );
}

function OptionRow({
  group,
  label,
  price,
  count,
  dim,
  onToggle,
  onRemove,
}: {
  group: VariantGroup;
  label: string;
  price: string | null;
  count: number;
  dim: boolean; // the group is full: only "−" does anything
  onToggle: () => void;
  onRemove: () => void;
}) {
  const single = !repeats(group);
  const selected = count > 0;
  if (!single) {
    // Each tap adds one more; "−" takes one off.
    return (
      <div
        className={`flex items-center gap-2 rounded-2xl border-2 pr-2 transition ${
          selected ? "border-brand-500 bg-brand-50" : "border-slate-100 bg-white"
        } ${dim && !selected ? "opacity-50" : ""}`}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-label={`${label}${selected ? `, ${count} picked` : ""}`}
          className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left active:scale-[0.98]"
        >
          <span
            className={`flex h-6 min-w-[1.5rem] shrink-0 items-center justify-center rounded-lg border-2 px-1 text-xs font-bold transition-colors ${
              selected ? "border-brand-500 bg-brand-500 text-on" : "border-slate-300"
            }`}
            aria-hidden="true"
          >
            {selected ? `${count}×` : ""}
          </span>
          <span className="min-w-0 flex-1 text-[15px] font-semibold text-slate-800">{label}</span>
          {price && <span className="shrink-0 text-sm font-bold text-slate-600">{price}</span>}
        </button>
        {selected && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove one ${label}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-lg font-bold leading-none text-brand-700 shadow-sm ring-1 ring-brand-200 transition active:scale-90"
          >
            −
          </button>
        )}
      </div>
    );
  }
  // One pick: a compact tile, two to a row, so a drink's sugar / ice / strength fit on one screen.
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onToggle}
      className={`flex min-h-[3.25rem] items-center gap-2.5 rounded-2xl border-2 px-3 py-2 text-left transition active:scale-[0.97] ${
        selected ? "border-brand-500 bg-brand-50" : "border-slate-100 bg-white hover:border-slate-200"
      }`}
    >
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
          selected ? "border-brand-500 bg-brand-500" : "border-slate-300"
        }`}
        aria-hidden="true"
      >
        {selected && <span className="h-2 w-2 rounded-full bg-white" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-snug text-slate-800">{label}</span>
        {price && <span className="block text-xs font-bold text-slate-600">{price}</span>}
      </span>
    </button>
  );
}

// Signed out on a members-only deal: sign in (or join free) and come back to this menu.
function MembersSignIn() {
  return (
    <button
      type="button"
      onClick={() => window.location.assign(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`)}
      className="mt-1 block text-left text-sm font-bold text-accent-700 underline underline-offset-2"
    >
      Sign in or join free for the members price
    </button>
  );
}
