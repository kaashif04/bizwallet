import { createAdminClient } from "@/lib/supabase/admin";
import { billState, type SignedBill } from "@/lib/billplz";

export const BOOKING_TOKEN = /^[\w-]{1,64}$/;

// Check a deposit bill (signed: what Billplz's callback/redirect said) and, if it's paid,
// tell the DB the deposit is in. wallet_booking_bills says which booking it's for.
// Idempotent: the callback and the return page can both call it.
export async function confirmBookingBill(billId: string, signed?: SignedBill | null): Promise<{ paid: boolean; token: string | null }> {
  const bill = await billState(billId, signed);
  if (!bill.paid) return { paid: false, token: null };
  const admin = createAdminClient();
  const { data: row } = await admin.from("wallet_booking_bills").select("token").eq("bill_id", billId).maybeSingle();
  const token = row?.token ?? null;
  if (!token || !BOOKING_TOKEN.test(token)) return { paid: false, token };
  const { error } = await admin.rpc("booking_confirm_deposit", {
    p_token: token,
    p_ref: billId,
    p_paid: bill.paidSen / 100,
  });
  if (error) throw new Error(error.message);
  return { paid: true, token };
}
