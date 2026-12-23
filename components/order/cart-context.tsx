"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useState,
} from "react";
import type { CartLine, MenuItem, VariantSelection } from "@/lib/order-types";
import type { VariantGroup } from "@/lib/menu-variants";
import { lineTotals } from "@/lib/free-items";

type State = { lines: CartLine[] };

type Action =
  | { type: "add"; item: MenuItem; quantity: number; selections: VariantSelection[]; note?: string }
  | { type: "note"; lineId: string; note: string }
  | { type: "inc"; lineId: string }
  | { type: "dec"; lineId: string }
  | { type: "remove"; lineId: string }
  | { type: "clear" }
  | { type: "load"; lines: CartLine[] }
  | { type: "sync"; items: Map<string, MenuItem>; groups: Record<string, VariantGroup[]> };

function signature(itemId: string, selections: VariantSelection[], note = ""): string {
  return (
    itemId +
    "|" +
    note.trim().toLowerCase() +
    "|" +
    selections
      .map((s) => s.modifierId)
      .sort()
      .join(",")
  );
}

function unitPriceOf(item: MenuItem, selections: VariantSelection[]): number {
  return item.price + selections.reduce((s, v) => s + (v.priceDelta || 0), 0);
}

function newLineId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "add": {
      const key = signature(action.item.id, action.selections, action.note);
      // Merge identical item + variant + note combos into one line (a different note is its own line).
      const existing = state.lines.find(
        (l) => signature(l.item.id, l.selections, l.note) === key
      );
      if (existing) {
        return {
          lines: state.lines.map((l) =>
            l === existing ? { ...l, quantity: l.quantity + action.quantity } : l
          ),
        };
      }
      const line: CartLine = {
        lineId: newLineId(),
        item: action.item,
        quantity: action.quantity,
        selections: action.selections,
        unitPrice: unitPriceOf(action.item, action.selections),
        note: action.note?.trim() || undefined,
      };
      return { lines: [...state.lines, line] };
    }
    case "inc":
      return {
        lines: state.lines.map((l) =>
          l.lineId === action.lineId ? { ...l, quantity: l.quantity + 1 } : l
        ),
      };
    case "dec":
      return {
        lines: state.lines.flatMap((l) =>
          l.lineId === action.lineId
            ? l.quantity > 1
              ? [{ ...l, quantity: l.quantity - 1 }]
              : []
            : [l]
        ),
      };
    case "note":
      return {
        lines: state.lines.map((l) =>
          l.lineId === action.lineId ? { ...l, note: action.note || undefined } : l
        ),
      };
    case "remove":
      return { lines: state.lines.filter((l) => l.lineId !== action.lineId) };
    case "clear":
      return { lines: [] };
    case "load":
      return { lines: action.lines };
    case "sync": {
      // The menu changed (or a kept cart came back hours later): sold-out or removed dishes
      // and options drop out, prices follow the menu. Same state when nothing changed.
      let changed = false;
      const lines = state.lines.flatMap((l) => {
        const item = action.items.get(l.item.id);
        const opts = new Map((action.groups[l.item.id] ?? []).flatMap((g) => g.options.map((o) => [o.id, o.priceDelta] as const)));
        if (!item || !item.isAvailable || l.selections.some((s) => !opts.has(s.modifierId))) {
          changed = true;
          return [];
        }
        const selections = l.selections.map((s) => ({ ...s, priceDelta: opts.get(s.modifierId)! }));
        const unitPrice = unitPriceOf(item, selections);
        if (unitPrice === l.unitPrice && item.price === l.item.price && item.regularPrice === l.item.regularPrice) return [l];
        changed = true;
        return [{ ...l, item, selections, unitPrice }];
      });
      return changed ? { lines } : state;
    }
  }
}

type CartValue = {
  ready: boolean; // the cart kept on the phone has been read
  lines: CartLine[];
  totalItems: number;
  totalPrice: number;
  saved: number; // menu deals: what the struck-out prices would have cost more
  lineTotal: (lineId: string) => number; // after free-with-spend items
  add: (item: MenuItem, quantity: number, selections: VariantSelection[], note?: string) => void;
  setNote: (lineId: string, note: string) => void;
  inc: (lineId: string) => void;
  dec: (lineId: string) => void;
  remove: (lineId: string) => void;
  clear: () => void;
  sync: (items: MenuItem[], groups: Record<string, VariantGroup[]>) => void;
};

const CartContext = createContext<CartValue | null>(null);

// storageKey: keep the cart on the phone, so a reload, a closed tab or a fresh QR scan
// doesn't empty it; a table cart for 3 hours, a pickup cart for a day. (Not for the kiosk.)
const KEEP_MS = (key: string) => (key.startsWith("bw_cart:t:") ? 3 : 24) * 3600_000;
export function CartProvider({ children, storageKey }: { children: React.ReactNode; storageKey?: string }) {
  const [state, dispatch] = useReducer(reducer, { lines: [] });
  // The kept cart is in: until then an empty cart means "not read yet", not "nothing in it".
  const [ready, setReady] = useState(!storageKey);
  useEffect(() => {
    if (!storageKey) return;
    try {
      const kept = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      if (kept?.at > Date.now() - KEEP_MS(storageKey) && Array.isArray(kept.lines) && kept.lines.length) dispatch({ type: "load", lines: kept.lines });
    } catch {
      // Blocked or corrupt storage: start empty.
    }
    setReady(true);
  }, [storageKey]);
  useEffect(() => {
    if (!storageKey || !ready) return;
    try {
      if (state.lines.length) localStorage.setItem(storageKey, JSON.stringify({ at: Date.now(), lines: state.lines }));
      else localStorage.removeItem(storageKey);
    } catch {
      // Storage full or blocked: the cart still works, it just won't survive a reload.
    }
  }, [storageKey, ready, state.lines]);

  const add = useCallback(
    (item: MenuItem, quantity: number, selections: VariantSelection[], note?: string) =>
      dispatch({ type: "add", item, quantity, selections, note }),
    []
  );
  const setNote = useCallback((lineId: string, note: string) => dispatch({ type: "note", lineId, note }), []);
  const inc = useCallback((lineId: string) => dispatch({ type: "inc", lineId }), []);
  const dec = useCallback((lineId: string) => dispatch({ type: "dec", lineId }), []);
  const remove = useCallback(
    (lineId: string) => dispatch({ type: "remove", lineId }),
    []
  );
  const clear = useCallback(() => dispatch({ type: "clear" }), []);
  const sync = useCallback((items: MenuItem[], groups: Record<string, VariantGroup[]>) => {
    const byId = new Map<string, MenuItem>();
    for (const i of items) {
      byId.set(i.id, i);
      for (const c of i.combos ?? []) byId.set(c.id, c);
    }
    dispatch({ type: "sync", items: byId, groups });
  }, []);

  const totalItems = state.lines.reduce((n, l) => n + l.quantity, 0);
  const value = useMemo<CartValue>(() => {
    const totals = lineTotals(state.lines);
    return {
      ready,
      lines: state.lines,
      totalItems,
      totalPrice: Array.from(totals.values()).reduce((s, n) => s + n, 0),
      saved: state.lines.reduce((s, l) => s + Math.max(0, (l.item.regularPrice ?? l.item.price) - l.item.price) * l.quantity, 0),
      lineTotal: (lineId: string) => totals.get(lineId) ?? 0,
      add,
      setNote,
      inc,
      dec,
      remove,
      clear,
      sync,
    };
  }, [ready, state.lines, totalItems, add, setNote, inc, dec, remove, clear, sync]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within <CartProvider>");
  return ctx;
}
