import type { DayHours, Hours } from "./guest-order";

// "02:00" -> "2am", "19:30" -> "7:30pm", "12:00" -> "12pm".
export function clock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h < 12 || h === 24 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""}${suffix}`;
}

// A dish's serving hours, [from, until, from2, until2] as "HH:MM:SS": "Available 7am to 12pm, 5pm to 10pm".
export function hoursLabel([from, until, from2, until2]: (string | null)[]): string {
  if (!from || !until) return "Not available right now";
  return `Available ${clock(from)} to ${clock(until)}${from2 && until2 ? `, ${clock(from2)} to ${clock(until2)}` : ""}`;
}

// Malaysia wall-clock time, for "opens tomorrow 10am" on a UTC server.
const kl = (d: Date) => new Date(d.toLocaleString("en-US", { timeZone: "Asia/Kuala_Lumpur" }));
export const klNow = () => kl(new Date());

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// A deal's end: "Ends 7pm" today, "Ends tonight" at midnight, "Ends Sun" this week, else "Ends 20 Nov" (KL time).
export function endsLabel(endsAt: string | null, now = new Date()): string | null {
  if (!endsAt) return null;
  const e = kl(new Date(endsAt));
  const n = kl(now);
  const days = Math.round(
    (new Date(e.getFullYear(), e.getMonth(), e.getDate()).getTime() - new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()) / 86_400_000
  );
  const hhmm = `${e.getHours()}:${String(e.getMinutes()).padStart(2, "0")}`;
  if (days <= 0) return `Ends ${clock(hhmm)}`;
  if (days === 1 && hhmm === "0:00") return "Ends tonight";
  if (days < 7) return `Ends ${DAYS[(e.getDay() + 6) % 7]}`;
  return `Ends ${e.getDate()} ${MONTHS[e.getMonth()]}`;
}

// What guest_store says about hours. ordering_open / last_order_at come from BizEazy POS's optional
// "last orders" cut-off; until it's set (or shipped) they're missing and open_now decides.
export type StoreHours = {
  open_now: boolean | null;
  today: DayHours;
  hours: Hours | null;
  ordering_open?: boolean | null;
  last_order_at?: string | null; // "HH:MM"
  prep_minutes?: number | null; // kitchen's prep time, for "ready in about 20 min"
};

export async function loadStore(
  supabase: { rpc: (fn: "guest_store", args: { p_outlet: string }) => PromiseLike<{ data: unknown }> },
  outletId: string
) {
  const { data } = await supabase.rpc("guest_store", { p_outlet: outletId });
  return data as StoreHours | null;
}

// Can the branch take orders for now? null = no hours set (always open). Closed, or past
// last orders, gives open: false with when it opens next.
export function orderingStatus(s: StoreHours, now = klNow()) {
  const l = openLabel(s.open_now, s.today, s.hours, now);
  if (l?.open && s.ordering_open === false) {
    const opens = nextOpening(s.hours, now);
    // Same wording as guest_place_order's refusal.
    return { open: false, text: s.last_order_at ? `Last orders were at ${clock(s.last_order_at)}.` : "Not taking orders now", opens };
  }
  return l;
}

export async function storeStatus(supabase: Parameters<typeof loadStore>[0], outletId: string) {
  const s = await loadStore(supabase, outletId);
  return s ? orderingStatus(s) : null;
}

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

// The pill text for a branch. open_now comes from the server (it knows about
// hours that run past midnight); we only work out when a closed branch opens.
export function openLabel(openNow: boolean | null, today: DayHours, hours: Hours | null, now = new Date()) {
  if (openNow === null) return null;
  if (openNow) return { open: true, text: today ? `Open now · closes ${clock(today.close)}` : "Open now" };
  const next = nextOpening(hours, now);
  return { open: false, text: next ? `Closed · opens ${next}` : "Closed", opens: next };
}

export function nextOpening(hours: Hours | null, now = new Date()): string | null {
  if (!hours?.length) return null;
  const day = (now.getDay() + 6) % 7; // Monday = 0
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const today = hours[day];
  if (today && nowMin < minutes(today.open)) return clock(today.open);
  for (let i = 1; i <= 7; i++) {
    const d = hours[(day + i) % 7];
    if (d) return i === 1 ? `tomorrow ${clock(d.open)}` : `${DAYS[(day + i) % 7]} ${clock(d.open)}`;
  }
  return null;
}

// Delivery windows ("07:00-12:00", Malaysia time) -> when it next starts: "at 2pm" or "tomorrow at 7am".
export function nextDeliveryStart(windows: string[] | undefined, now = klNow()): string | null {
  const starts = (windows ?? []).map((w) => w.split("-")[0]).sort();
  if (!starts.length) return null;
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const next = starts.find((t) => t > hhmm);
  return next ? `at ${clock(next)}` : `tomorrow at ${clock(starts[0])}`;
}

// Minutes since midnight in Malaysia (UTC+8 all year).
export const klMinutes = (now = Date.now()) => (Math.floor(now / 60_000) + 480) % 1440;

// Where a daily "HH:MM" window stands. No window = always on; it may cross midnight ("22:00" to "02:00").
export function windowState(from: string | null | undefined, until: string | null | undefined, now: number): "on" | "before" | "over" {
  if (!from || !until) return "on";
  const [f, u] = [minutes(from), minutes(until)];
  if (f < u) return now < f ? "before" : now < u ? "on" : "over";
  return now >= f || now < u ? "on" : "before";
}
