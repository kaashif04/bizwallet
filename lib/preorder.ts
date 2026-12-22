// Pre-order offers (BizEazy POS guest_preorder_offers): a named offer on chosen dishes for set
// days and time windows, ordered and paid ahead, delivered by the restaurant's own rider.

export type PreorderItem = {
  menu_item_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  available: boolean;
  list_price: number; // the normal price, shown struck out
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
  banner_url?: string | null; // the offer's banner: a wide food photo, no text, calm dark space on the left
};

const KL = "Asia/Kuala_Lumpur";

// ["2026-12-25", "2026-12-26", "2027-01-02"] -> "25, 26 Dec, 2 Jan"; past three days "+2 more".
export function shortDates(dates: string[]): string {
  const days = dates.slice(0, 3).map((d) => dayLabel(d).split(" ").slice(1)); // ["25", "Dec"]
  const text = days.map(([d, m], i) => (days[i + 1]?.[1] === m ? d : `${d}\u00a0${m}`)).join(", ");
  return dates.length > 3 ? `${text} +${dates.length - 3}\u00a0more` : text;
}

// "2026-12-21" -> "Mon 21 Dec" (a calendar date: no time zone shift).
export function dayLabel(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).replace(",", "");
}

// Has today's window ("12:00-14:00") already started, in the restaurant's time? Other days: never.
export function windowStarted(date: string, w: string): boolean {
  const now = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Kuala_Lumpur" }); // "2026-12-22 13:05:09"
  return now.slice(0, 10) === date && now.slice(11, 16) >= w.split("-")[0].padStart(5, "0");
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

// "20:00" -> "8pm", "20:30" -> "8:30pm".
const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h >= 12 ? "pm" : "am"}`;
};
// "12:00-14:00" -> "12-2pm", "11:30-13:00" -> "11:30am-1pm".
export function shortWindow(w: string): string {
  const [a, b] = w.split("-");
  if (!b) return w;
  const x = clock(a), y = clock(b);
  return x.slice(-2) === y.slice(-2) ? `${x.slice(0, -2)}-${y}` : `${x}-${y}`;
}
// What people call the slot: "Lunch" for 12-2pm, "Dinner" for 5-7pm.
export function mealName(w: string): string {
  const h = Number(w.slice(0, 2));
  return h < 11 ? "Breakfast" : h < 15 ? "Lunch" : h < 17 ? "Tea" : "Dinner";
}
// "Order by 8pm the day before"
export function cutoffRule(o: PreorderOffer): string {
  const when = o.cutoff_days === 0 ? "the same day" : o.cutoff_days === 1 ? "the day before" : `${o.cutoff_days} days before`;
  return `Order by ${clock(o.cutoff_time)} ${when}`;
}
// "Free delivery within 5 km" / "Delivery RM 5.00 within 5 km"
export function deliveryLine(o: PreorderOffer): string {
  const fee = Number(o.delivery_fee);
  return `${fee === 0 ? "Free delivery" : `Delivery ${rm(fee)}`} within ${Number(o.delivery_km)} km`;
}
// "Value Set 1 (2-3 pax)" -> { name: "Value Set 1", pax: "2-3 pax" }
export function splitPax(name: string): { name: string; pax: string | null } {
  const m = name.match(/^(.*?)\s*\(([^()]*\bpax)\)\s*$/i);
  return m ? { name: m[1], pax: m[2] } : { name, pax: null };
}
// The offer's banner, else its first dish photo; null = the designed gradient.
export const offerImage = (o: PreorderOffer) => o.banner_url || o.items.find((i) => i.image_url)?.image_url || null;
// "sets" when every dish is a set, else "items".
export const unit = (o: PreorderOffer) => (o.items.every((i) => /\bset\b/i.test(i.name)) ? "set" : "item");

// "Save 15%": what's saved off list_price at the price shown, rounded down to a whole percent.
// Offer prices are rounded to the nearest 10 sen (123.75 less 15% = 105.1875, sold at 105.20),
// so up to 5 sen of that rounding is allowed for: else 15% off would read "Save 14%".
export const savePct = (list: number, shown: number) => (list > shown ? Math.floor(((list - shown + 0.05) / list) * 100) : 0);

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
  eq(shortDates(["2026-12-25", "2026-12-26", "2027-01-02"]), "25, 26\u00a0Dec, 2\u00a0Jan");
  eq(shortDates(["2026-12-25"]), "25\u00a0Dec");
  eq(shortDates(["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"]), "25, 26, 27\u00a0Dec +2\u00a0more");
  eq(cutoffLabel("2026-12-20T12:00:00+00:00"), "Order by 8:00pm, Sun 20 Dec");
  eq(shortWindow("12:00-14:00"), "12-2pm");
  eq(shortWindow("17:00-19:00"), "5-7pm");
  eq(shortWindow("11:30-13:00"), "11:30am-1pm");
  eq(mealName("12:00-14:00"), "Lunch");
  eq(mealName("17:00-19:00"), "Dinner");
  eq(splitPax("Value Set 1 (2-3 pax)").pax, "2-3 pax");
  eq(splitPax("Value Set 1 (2-3 pax)").name, "Value Set 1");
  eq(splitPax("Nasi Lemak").pax, null);
  eq(Math.round(km({ lat: 3.140958, lng: 101.629855 }, { lat: 3.140958, lng: 101.674855 }) * 10) / 10, 5);
  eq(savePct(123.75, 105.2), 15);
  eq(savePct(123.75, 99), 20);
  eq(savePct(100, 85.5), 14);
  eq(savePct(100, 100), 0);
  eq(savePct(100, 120), 0);
  console.log("preorder ok");
}
