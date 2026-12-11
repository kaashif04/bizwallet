// Pre-order offers (BizEazy POS guest_preorder_offers): a named offer on chosen dishes for set
// days and time windows, ordered and paid ahead, delivered by the restaurant's own rider.

export type PreorderItem = {
  menu_item_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  available: boolean;
  list_price: number; // never shown struck out (BizPos asked)
  price: number; // everyone's price
  member_price: number; // a signed-in member's price
};
export type PreorderDay = { date: string; closes_at: string; windows: { window: string; left: number | null }[] };
export type PreorderOffer = {
  id: string;
  name: string;
  label: string | null;
  note: string | null;
  discount_pct: number;
  member_extra_pct: number;
  is_member: boolean;
  delivery_km: number;
  delivery_fee: number;
  allow_pickup: boolean;
  cutoff_days: number;
  cutoff_time: string;
  items: PreorderItem[];
  days: PreorderDay[];
};

const KL = "Asia/Kuala_Lumpur";

// "2026-12-21" -> "Mon 21 Dec" (a calendar date: no time zone shift).
export function dayLabel(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).replace(",", "");
}

// "12:00-14:00" -> "12:00-2:00pm", "11:00-13:00" -> "11:00am-1:00pm".
export function windowLabel(w: string): string {
  const [a, b] = w.split("-").map((t) => {
    const [h, m] = t.split(":").map(Number);
    return { t: `${h % 12 || 12}:${String(m).padStart(2, "0")}`, pm: h >= 12 };
  });
  if (!b) return w;
  return a.pm === b.pm ? `${a.t}-${b.t}${b.pm ? "pm" : "am"}` : `${a.t}${a.pm ? "pm" : "am"}-${b.t}${b.pm ? "pm" : "am"}`;
}

// closes_at -> "Order by 8:00pm, Sun 20 Dec" (the restaurant's time).
export function cutoffLabel(closesAt: string): string {
  const d = new Date(closesAt);
  const time = d.toLocaleTimeString("en-US", { timeZone: KL, hour: "numeric", minute: "2-digit" }).replace(" ", "").toLowerCase();
  const day = d.toLocaleDateString("en-GB", { timeZone: KL, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  return `Order by ${time}, ${day}`;
}

export const rm = (n: number) => `RM ${n.toFixed(2)}`;

// The day and window an order was placed for, kept on the phone that placed it:
// guest_order_status reports scheduled but not (yet) the slot.
const slotKey = (id: string) => `bw_preorder:${id}`;
export type PreorderSlot = { date: string; window: string; delivery: boolean };
export function saveSlot(id: string, s: PreorderSlot) {
  try {
    localStorage.setItem(slotKey(id), JSON.stringify(s));
  } catch {}
}
export function loadSlot(id: string): PreorderSlot | null {
  try {
    return JSON.parse(localStorage.getItem(slotKey(id)) ?? "null");
  } catch {
    return null;
  }
}

// Straight-line km, for the "x km" hint (the database decides with its own check).
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Self-check: node --experimental-strip-types lib/preorder.ts
if (typeof process !== "undefined" && process.argv[1]?.endsWith("preorder.ts")) {
  const eq = (a: unknown, b: unknown) => {
    if (a !== b) throw new Error(`${a} !== ${b}`);
  };
  eq(windowLabel("12:00-14:00"), "12:00-2:00pm");
  eq(windowLabel("17:00-19:00"), "5:00-7:00pm");
  eq(windowLabel("11:00-13:00"), "11:00am-1:00pm");
  eq(windowLabel("09:30-11:00"), "9:30-11:00am");
  eq(dayLabel("2026-12-21"), "Mon 21 Dec");
  eq(cutoffLabel("2026-12-20T12:00:00+00:00"), "Order by 8:00pm, Sun 20 Dec");
  eq(Math.round(km({ lat: 3.140958, lng: 101.629855 }, { lat: 3.140958, lng: 101.674855 }) * 10) / 10, 5);
  console.log("preorder ok");
}
