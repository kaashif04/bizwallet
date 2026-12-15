import { NextResponse } from "next/server";
import { confirmBookingBill } from "@/lib/booking-payment";
import { signedBill } from "@/lib/billplz";

// Billplz posts here (server to server) when a deposit bill changes.
// We trust its fields only if Billplz's X Signature checks out; otherwise the bill is looked up.
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const id = form?.get("id");
  if (typeof id !== "string" || !id) return NextResponse.json({ error: "Missing bill id" }, { status: 400 });
  try {
    await confirmBookingBill(id, signedBill(form!.entries() as Iterable<[string, string]>));
    return NextResponse.json({ ok: true });
  } catch (e) {
    // 500 makes Billplz retry the callback.
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
