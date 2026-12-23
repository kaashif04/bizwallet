// Shared types for the ordering flow (used by both server and client).

export type MenuItem = {
  id: string;
  outletId: string;
  name: string;
  description?: string | null;
  vegetarian?: boolean;
  category: string;
  categoryId?: string | null;
  menuGroup?: string | null; // top-level menu tab, from BizEazy POS menu_group
  price: number; // already the deal price while a menu deal runs
  regularPrice?: number | null; // the normal price during a deal (struck out)
  membersPrice?: number | null; // members-only deal price, shown to people not signed in
  // BizEazy POS "free with spend" rule, see lib/free-items.ts.
  freeFromSpend?: number | null;
  freeSpendCategoryIds?: string[];
  freeByCount?: boolean; // freeFromSpend counts items (trays), not RM
  freeHint?: string; // e.g. "Free with RM20 of Steamboat"
  imageUrl?: string | null; // BizEazy POS photo (public URL, <=1200px) or null
  emoji?: string;
  isAvailable?: boolean;
  hours?: string; // not orderable because it's outside its serving hours: "Available 10am to 7pm"
  externalPosId?: string | null;
  // "Make it a meal": the store's combos of this dish (each its own menu item), and for a
  // combo, the dish it belongs to. A combo is ordered with combo_id (see toOrderItem).
  combos?: MenuItem[];
  comboOf?: string;
};

export type VariantSelection = {
  modifierId: string; // BizEazy POS modifiers.id — the only thing sent when ordering
  group: string; // e.g. "Sugar level"
  option: string; // e.g. "50%"
  priceDelta: number; // display only; the server prices the order
};

// "Clear, 2× Fish Ball, Salmon": repeats counted, in the order first picked (like BizEazy POS's summary).
export function pickSummary(sels: VariantSelection[]): string {
  const n = new Map<string, number>();
  for (const s of sels) n.set(s.option, (n.get(s.option) ?? 0) + 1);
  return Array.from(n, ([o, c]) => (c > 1 ? `${c}× ${o}` : o)).join(", ");
}

export type CartLine = {
  lineId: string;
  item: MenuItem;
  quantity: number;
  selections: VariantSelection[];
  unitPrice: number; // base price + selection deltas
  note?: string; // the customer's note for the kitchen on this dish ("no chilli")
};
