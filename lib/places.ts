// Loyalty is per company: one card per company the member has joined.

export type Place = {
  company_id: string;
  company: string;
  joined_at: string;
  marketing_consent: boolean;
  points_balance: number | null;
  points_earned: number | null;
  tier: { name: string | null; color: string | null; discount: number | null; points_required?: number | null };
  next_tier: { name: string; points_required: number } | null;
  // Yearly tiers (sent by wallet_my_places once BizPos turns them on): the tier is kept
  // until tier_until; tier_points are the points earned in the current tier year.
  tier_until?: string | null;
  tier_points?: number | null;
  last_visit: string | null;
  branches: { id: string; name: string; cover_url: string | null; open_now: boolean | null; pickup: boolean }[];
};

export type Reward = {
  id: string;
  company_id: string;
  name: string;
  description: string | null;
  points_cost: number;
  kind: string;
  value: number | null;
  outlet_name?: string | null; // set when the reward is limited to one branch
  menu_item_id?: string | null; // free_item: the dish it gives; none = the free item is chosen at the counter
  image_url?: string | null; // that dish's menu photo, if it has one
};

export type Voucher = {
  id: string;
  company_id: string;
  code: string;
  title: string;
  created_at: string;
  status: string; // active | used
  kind: string | null; // voucher (RM off) | free_item
  value: number | null;
  used_at: string | null;
  outlet_name?: string | null; // set when its reward is limited to one branch
  counter_only?: boolean; // a free item not linked to a dish: staff give it at the counter
  expires_at?: string | null; // BizPos ends it then (null = never)
};

// Customers know the restaurants, not the company behind them: "A1 Bistro & Kiya's
// Restaurant". Points are shared across a company, so every restaurant is named.
export function storeNames(names: string[], fallback: string): string {
  const u = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  if (u.length <= 1) return u[0] ?? fallback;
  if (u.length === 2) return `${u[0]} & ${u[1]}`;
  return `${u[0]}, ${u[1]} +${u.length - 2} more`;
}

export const groupBy = <T extends { company_id: string }>(rows: T[]) =>
  rows.reduce<Record<string, T[]>>((m, r) => ((m[r.company_id] ??= []).push(r), m), {});

// The branch a member was at most recently (their last bill's, else the newest
// membership's first branch), for a phone that hasn't remembered a restaurant yet:
// a new phone, or a cleared browser.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function lastPlaceId(supabase: { rpc: (fn: string) => PromiseLike<{ data: any }> }): Promise<string | null> {
  const [{ data: bills }, { data }] = await Promise.all([supabase.rpc("wallet_my_bills"), supabase.rpc("wallet_my_places")]);
  const last = ((bills ?? []) as { outlet_id: string; created_at: string }[]).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (last) return last.outlet_id;
  const places = ((data ?? []) as Place[]).filter((p) => p.branches.length);
  const at = (p: Place) => p.last_visit ?? p.joined_at ?? "";
  places.sort((a, b) => at(b).localeCompare(at(a)));
  return places[0]?.branches[0]?.id ?? null;
}
