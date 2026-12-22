// A running menu deal (BizEazy POS wallet_deals). price is already the deal price everywhere.
export type DealItem = {
  id: string;
  name: string;
  image_url: string | null;
  price: number;
  regular_price: number;
  dine_in_only?: boolean; // not sold for pickup (e.g. steamboat sets)
};
export type Deal = {
  id: string;
  title: string | null;
  members_only?: boolean; // the deal price is for signed-in members only
  kind: "percent" | "amount";
  value: number;
  ends_at: string | null;
  menu_item_id: string | null;
  category_id: string | null;
  category: string | null;
  items: DealItem[];
};

// "20% off", "RM5 off", "RM2.50 off"
export function dealBadge(d: Pick<Deal, "kind" | "value">): string {
  const v = Number(d.value);
  return d.kind === "percent" ? `${v}% off` : `RM${Number.isInteger(v) ? v : v.toFixed(2)} off`;
}

// The dish whose price a card prints: a dish deal's own dish, else the category's cheapest.
export const dealDish = (d: Deal): DealItem | undefined =>
  d.menu_item_id ? d.items.find((i) => i.id === d.menu_item_id) ?? d.items[0] : [...d.items].sort((a, b) => a.price - b.price)[0];

// Cheapest card first: a phone fits about two. Ties keep the server's order; a deal with no dish goes last.
export const byPrice = (deals: Deal[]) => [...deals].sort((a, b) => (dealDish(a)?.price ?? Infinity) - (dealDish(b)?.price ?? Infinity));

// A deal on one dish is headed by the dish: several can share one owner's title ("Dine-in 20% off").
// A category deal: the owner's title, else "20% off Tofu".
export const dealTitle = (d: Deal) =>
  (d.menu_item_id && dealDish(d)?.name) ||
  (d.title ?? `${dealBadge(d)} ${d.category ?? d.items[0]?.name ?? ""}`.trim());
