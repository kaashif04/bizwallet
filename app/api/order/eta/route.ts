import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { etaMinutes, type EtaLine } from "@/lib/eta";

type Line = { menu_item_id: string; quantity: number };
const UUID = /^[0-9a-f-]{36}$/i;

// How long a pickup takes, by kitchen station: a drink isn't 20 minutes, and a busy kitchen is
// slower. Either a cart ({ outlet_id, items }) or a placed order ({ order_id, claim_token }),
// timed from when it was paid. Returns { minutes } from now, or { ready_by } for an order.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const admin = createAdminClient();
  let outlet: string = body.outlet_id;
  let lines: Line[] = Array.isArray(body.items) ? body.items : [];
  let start = Date.now();
  let txId: string | null = null;

  if (typeof body.order_id === "string") {
    const { data: o } = await admin
      .from("guest_orders")
      .select("outlet_id, claim_token, items, paid_at, created_at, transaction_id")
      .eq("id", body.order_id)
      .maybeSingle();
    if (!o || !body.claim_token || o.claim_token !== body.claim_token) return NextResponse.json({ error: "Not found" }, { status: 404 });
    outlet = o.outlet_id;
    lines = (o.items as Line[]) ?? [];
    start = new Date(o.paid_at ?? o.created_at).getTime();
    txId = o.transaction_id;
  }
  lines = lines.filter((l) => typeof l?.menu_item_id === "string" && UUID.test(l.menu_item_id)).slice(0, 40);
  if (typeof outlet !== "string" || !UUID.test(outlet) || !lines.length) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const station = "menu_categories(station_id, kitchen_stations(name))";
  const since = new Date(Math.min(start, Date.now()) - 60 * 60_000).toISOString();
  const [{ data: s }, { data: dishes }, { data: open }] = await Promise.all([
    admin.from("outlet_settings").select("pickup_prep_minutes").eq("outlet_id", outlet).maybeSingle(),
    admin.from("menu_items").select(`id, ${station}`).eq("outlet_id", outlet).in("id", lines.map((l) => l.menu_item_id)),
    // The queue: other tickets still being made, sent in the last hour before this order.
    admin
      .from("transaction_items")
      .select(`quantity, transaction_id, menu_items(${station}), transactions!inner(outlet_id)`)
      .eq("transactions.outlet_id", outlet)
      .in("kitchen_status", ["queued", "preparing"])
      .gte("created_at", since)
      .lte("created_at", new Date(start).toISOString())
      .limit(500),
  ]);

  type Cat = { station_id: string | null; kitchen_stations: { name: string } | null } | null;
  const where = (c: Cat): EtaLine["station"] => ({ id: c?.station_id ?? "none", name: c?.kitchen_stations?.name ?? "" });
  const byId = new Map((dishes ?? []).map((d) => [d.id, where(d.menu_categories as unknown as Cat)]));
  const mine: EtaLine[] = lines.map((l) => ({ station: byId.get(l.menu_item_id) ?? where(null), quantity: Math.max(1, Number(l.quantity) || 1) }));
  const queue: EtaLine[] = (open ?? [])
    .filter((r) => r.transaction_id !== txId)
    .map((r) => ({
      station: where((r.menu_items as unknown as { menu_categories: Cat } | null)?.menu_categories ?? null),
      quantity: r.quantity,
    }));

  const minutes = etaMinutes(mine, queue, s?.pickup_prep_minutes ?? 20);
  return body.order_id
    ? NextResponse.json({ ready_by: new Date(start + minutes * 60_000).toISOString() })
    : NextResponse.json({ minutes });
}
