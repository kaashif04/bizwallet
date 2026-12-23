import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { billplzEnabled } from "@/lib/billplz";
import { dropBillPayment } from "@/lib/pickup-payment";
import { TAKEOVER_MS } from "@/lib/table-bill";

// Someone at the table started paying and walked away. After TAKEOVER_MS any phone there can free
// the bill ("Pay instead") rather than wait for the cleanup. The table's QR token is the pass: it
// already shows the bill and lets its holder pay it.

// Payments still at the bank for this table's open bill, and how long until they can be taken over.
async function holds(token: unknown) {
  if (typeof token !== "string" || !/^[\w-]{1,64}$/.test(token)) return null;
  const admin = createAdminClient();
  const { data: bill, error } = await admin.rpc("guest_table_bill", { p_token: token });
  if (error) throw new Error(error.message);
  const id = (bill as { id?: string } | null)?.id;
  if (!id) return { rows: [], wait: 0 };
  const { data, error: e } = await admin
    .from("wallet_bill_payments")
    .select("id, payment_ref, created_at")
    .eq("transaction_id", id)
    .eq("status", "pending");
  if (e) throw new Error(e.message);
  const rows = data ?? [];
  // The newest decides: freeing only the older ones would still leave the bill held.
  const newest = Math.max(0, ...rows.map((r) => Date.parse(r.created_at)));
  return { rows, wait: Math.max(0, newest + TAKEOVER_MS - Date.now()) };
}

const failed = (e: unknown) => NextResponse.json({ error: (e as Error).message }, { status: 502 });

// When can it be taken over (ms from now), and is the payment this phone remembers (mine) still one of them?
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  try {
    const h = await holds(q.get("token"));
    if (!h) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    return NextResponse.json({ wait: h.wait, mine: h.rows.some((r) => r.id === q.get("mine")) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return failed(e);
  }
}

// Free the bill. paid: the bank says one of them went through after all, so it was settled instead.
export async function POST(request: Request) {
  if (!billplzEnabled() || process.env.BILL_SPLIT !== "1") {
    return NextResponse.json({ error: "Please pay at the counter." }, { status: 503 });
  }
  const { token } = await request.json().catch(() => ({}));
  try {
    const h = await holds(token);
    if (!h) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    if (h.wait > 0) return NextResponse.json({ wait: h.wait }, { status: 409 });
    let paid = false;
    for (const r of h.rows) if ((await dropBillPayment(r)).paid) paid = true;
    return NextResponse.json({ paid });
  } catch (e) {
    console.error("Bill takeover failed:", (e as Error).message);
    return NextResponse.json({ error: "Couldn't free this bill. Please try again, or pay at the counter." }, { status: 502 });
  }
}
