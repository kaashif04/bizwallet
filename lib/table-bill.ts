// The table's bill as the Bill tab, the table home and the order page all read it:
// one loader, one set of rules for who can pay what online.
import type { TableBill } from "./guest-order";
import type { createClient } from "./supabase/client";

export type OpenBill = Extract<TableBill, { open: true }>;
export type PayMode = "all" | "mine";

// "RM1,234.50"
export const rm = (n: number) => `${n < 0 ? "-" : ""}RM${Math.abs(Number(n)).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sen = (n: number) => Math.round(Number(n) * 100);
export const sameAmount = (a: number, b: number) => sen(a) === sen(b);
// "RM10", "RM12.50"
export const rmShort = (n: number) => rm(n).replace(/\.00$/, "");

// Every top-level dish still to pay, grouped by who ordered it: this phone first ("You"),
// dishes the staff added ("Table") last.
export function unpaidPeople(bill: OpenBill): string[] {
  const ids = new Set(bill.items.map((i) => i.id));
  const who = new Set(
    bill.items.filter((i) => !i.paid && !(i.parent_id && ids.has(i.parent_id))).map((i) => (i.mine ? "You" : i.who || "Table"))
  );
  const rank = (w: string) => (w === "You" ? 0 : w === "Table" ? 2 : 1);
  return Array.from(who).sort((a, b) => rank(a) - rank(b));
}

export type PayPlan = {
  // pay: a button; held: someone is at the bank page; counter: nothing can be paid online; paid: nothing left
  state: "pay" | "held" | "counter" | "paid";
  solo: boolean; // one person ordered everything, so there is only one amount to pay
  all: number | null; // "Pay for the table"
  mine: number | null; // "Pay my order", only when others ordered too
};

// Same rules as guest_bill_pay_start and wallet_bill_pay_start, which have the last word.
export function payPlan(bill: OpenBill, online: boolean): PayPlan {
  const solo = unpaidPeople(bill).length <= 1;
  const none = { solo, all: null, mine: null };
  if (bill.remaining <= 0) return { state: "paid", ...none };
  if (bill.held > 0) return { state: "held", ...none };
  const min = Number(bill.online_pay_min ?? 0);
  const all = online && bill.can_pay_all && bill.subtotal >= min ? bill.remaining : null;
  const mine = online && bill.my_due > 0 && Number(bill.my_food ?? 0) >= min && !(solo && all !== null) ? bill.my_due : null;
  return { state: all === null && mine === null ? "counter" : "pay", solo, all, mine };
}

// How long a payment at the bank page keeps everyone else out before another phone can "Pay instead".
export const TAKEOVER_MS = 3 * 60_000;

// The bill as it will be once the payment holding it is given up (can_pay_all is false while it's held).
export const freed = (bill: OpenBill): OpenBill => ({
  ...bill,
  held: 0,
  can_pay_all: sen(bill.paid - (bill.booking_credit ?? 0)) <= 0 && !(Number(bill.paid_at_counter) > 0),
});

// What a link or button elsewhere should say and open, given the plan: one action.
export function payAction(plan: PayPlan): { mode: PayMode; label: string; amount: number } | null {
  if (plan.all !== null) return { mode: "all", label: plan.solo ? "Pay online" : "Pay for the table", amount: plan.all };
  if (plan.mine !== null) return { mode: "mine", label: "Pay my order", amount: plan.mine };
  return null;
}

type Client = ReturnType<typeof createClient>;

export const claims = (orders: { id: string; claimToken: string }[]) => orders.map((o) => ({ id: o.id, claim_token: o.claimToken }));

// Signed out, the bill can't tell which dishes are this phone's: guest_bill_mine works it
// out from this phone's orders (their claim tokens) and sets my_due and my_food.
export async function loadTableBill(
  supabase: Client,
  token: string,
  orders: { id: string; claimToken: string }[],
  guest?: boolean // unknown: signed out when there is no session
): Promise<{ bill: TableBill | null; error: string | null }> {
  const signedOut = guest ?? !(await supabase.auth.getSession()).data.session;
  const [{ data, error }, mine] = await Promise.all([
    supabase.rpc("guest_table_bill", { p_token: token }),
    signedOut && orders.length
      ? supabase.rpc("guest_bill_mine", { p_token: token, p_orders: claims(orders) })
      : null,
  ]);
  if (error || !data) return { bill: null, error: error?.message ?? null };
  const bill = data as TableBill;
  const m = mine?.data as { open?: boolean; items: string[]; my_due: number; my_food: number; online_pay_min: number | null } | null | undefined;
  if (!bill.open || !m?.open) return { bill, error: null };
  const ids = new Set(m.items);
  return {
    bill: {
      ...bill,
      items: bill.items.map((i) => ({ ...i, mine: i.mine || ids.has(i.id) })),
      my_due: m.my_due,
      my_food: m.my_food,
      online_pay_min: m.online_pay_min ?? bill.online_pay_min,
    },
    error: null,
  };
}

// Points an amount earns here. The same rule as the cart: no programme row earns 1 a ringgit.
export const pointsFor = (amount: number, perRm: number | null) => Math.floor(Math.round(amount * 100 * (perRm ?? 0)) / 100);
export const signInLabel = (points: number) => (points > 0 ? `Sign in, earn ${points.toLocaleString("en-MY")} point${points === 1 ? "" : "s"}` : "Sign in");

// The company's points per RM1, for "Sign in, earn 36 points" on a page that only knows the table.
// Kept for the page load; null = no points programme, or it couldn't be read.
const rates = new Map<string, Promise<number | null>>();
export function pointsRate(supabase: Client, token: string): Promise<number | null> {
  if (!rates.has(token))
    rates.set(
      token,
      (async () => {
        const { data: home } = await supabase.rpc("guest_table_home", { p_token: token });
        const company = (home as { outlet?: { company_id?: string } } | null)?.outlet?.company_id;
        if (!company) return null;
        const { data, error } = await supabase.from("loyalty_programs").select("is_enabled, points_per_rm").eq("company_id", company).maybeSingle();
        return error || data?.is_enabled === false ? null : Number(data?.points_per_rm ?? 1);
      })()
    );
  return rates.get(token)!;
}

// Outside the Bill tab: the one thing to do about this bill, or why there is no button.
export function payNext(bill: OpenBill, online: boolean, token: string): { href: string; mode: PayMode | null; label: string } | { note: string } {
  const plan = payPlan(bill, online);
  const act = payAction(plan);
  const page = `/order/t/${token}/bill`;
  if (act) return { href: `${page}?pay=${act.mode}`, mode: act.mode, label: act.label };
  if (plan.state !== "held") return { note: "Pay at the counter" };
  let own = null;
  try {
    own = localStorage.getItem(`bw_bill_pay:${token}`); // this phone left the bank page open (BillSplit saves it)
  } catch {}
  return own && online ? { href: page, mode: null, label: "Continue paying" } : { note: "Someone is paying now" };
}
