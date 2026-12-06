import type { MenuItem, VariantSelection } from "@/lib/order-types";
import { isBungkus, type VariantGroup } from "@/lib/menu-variants";

// One line of a past guest order, as the app sent it (guest_orders.items).
export type PastLine = { menu_item_id: string; name: string; quantity: number; modifier_ids?: string[] | null };
export type PastOrder = { id: string; created_at: string; items: PastLine[] };

// Rebuild a past order against today's menu: dishes that are gone, or whose
// required choice is gone, are skipped rather than guessed.
export function rebuild(order: PastOrder, byId: Map<string, MenuItem>, groupsByItem: Record<string, VariantGroup[]>, packed = false) {
  const lines: { item: MenuItem; qty: number; sels: VariantSelection[] }[] = [];
  let missing = 0;
  for (const l of order.items) {
    const item = byId.get(l.menu_item_id);
    if (!item || item.isAvailable === false) {
      missing++;
      continue;
    }
    const groups = groupsByItem[item.id] ?? [];
    const sels: VariantSelection[] = [];
    for (const id of l.modifier_ids ?? []) {
      for (const g of groups) {
        const o = g.options.find((x) => x.id === id);
        if (o) sels.push({ modifierId: o.id, group: g.label, option: o.label, priceDelta: o.priceDelta ?? 0 });
      }
    }
    // Pickup and delivery are always packed, even if the last order was at a table.
    if (packed) for (const g of groups) if (isBungkus(g) && g.options[0] && !sels.some((v) => g.options.some((o) => o.id === v.modifierId))) {
      const o = g.options[0];
      sels.push({ modifierId: o.id, group: g.label, option: o.label, priceDelta: o.priceDelta ?? 0 });
    }
    // A required group short of its picks (e.g. a pick-8 set with a tray gone) can't be re-ordered.
    const unmet = groups.some(
      (g) => g.required && sels.filter((s) => g.options.some((o) => o.id === s.modifierId)).length < Math.max(g.minSelect ?? 0, 1)
    );
    if (unmet) {
      missing++;
      continue;
    }
    lines.push({ item, qty: Math.max(1, l.quantity), sels });
  }
  const total = lines.reduce((s, l) => s + (l.item.price + l.sels.reduce((d, v) => d + v.priceDelta, 0)) * l.qty, 0);
  return { lines, missing, total };
}
