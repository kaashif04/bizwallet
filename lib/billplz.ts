import { createHmac, timingSafeEqual } from "crypto";

// Billplz (FPX online banking) for prepaid pickup orders. SERVER-ONLY.
// Env: BILLPLZ_API_KEY, BILLPLZ_COLLECTION_ID, BILLPLZ_SANDBOX=1 for testing,
// BILLPLZ_X_SIGNATURE_KEY to trust Billplz's signed callback/redirect.
// We never trust what the browser or a callback says about payment unless Billplz
// signed it; otherwise we re-read the bill from Billplz with our secret key.

export type Bill = {
  id: string;
  url: string;
  paid: boolean;
  state: string;
  amount: number;
  paid_amount: number;
  reference_1: string | null; // what we put in reference_1 when the bill was made (a booking's token)
};

const root = () => (process.env.BILLPLZ_SANDBOX === "1" ? "https://www.billplz-sandbox.com/api" : "https://www.billplz.com/api");
const base = () => root() + "/v3";

export const billplzEnabled = () => !!(process.env.BILLPLZ_API_KEY && process.env.BILLPLZ_COLLECTION_ID);

async function call(path: string, init?: RequestInit): Promise<Bill> {
  const res = await fetch(base() + path, {
    ...init,
    headers: { Authorization: "Basic " + Buffer.from(process.env.BILLPLZ_API_KEY + ":").toString("base64") },
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message?.toString() ?? `Billplz error ${res.status}`);
  return body as Bill;
}

// One Billplz collection per kind of payment, so the dashboard filters by it and the payer sees the
// matching name. A kind with no BILLPLZ_COLLECTION_<KIND> set falls back to BILLPLZ_COLLECTION_ID.
export type BillKind = "pickup" | "delivery" | "dinein" | "kiosk" | "booking";
const collectionFor = (kind: BillKind) => process.env[`BILLPLZ_COLLECTION_${kind.toUpperCase()}`] || process.env.BILLPLZ_COLLECTION_ID!;

export function createBill(p: {
  kind: BillKind;
  outlet?: string; // shown as reference 2 so bills can be searched by restaurant

  email?: string; // Billplz needs an email or a mobile
  mobile?: string;
  name: string;
  amountSen: number;
  description: string;
  callbackUrl: string;
  redirectUrl: string;
  reference: string;
}) {
  const form = new URLSearchParams({
    collection_id: collectionFor(p.kind),
    ...(p.email ? { email: p.email } : {}),
    ...(p.mobile ? { mobile: p.mobile } : {}),
    name: p.name.slice(0, 255),
    amount: String(p.amountSen),
    description: p.description.slice(0, 200),
    callback_url: p.callbackUrl,
    redirect_url: p.redirectUrl,
    reference_1_label: "Order",
    reference_1: p.reference,
    ...(p.outlet ? { reference_2_label: "Restaurant", reference_2: p.outlet.slice(0, 120) } : {}),
  });
  return call("/bills", { method: "POST", body: form });
}

export const getBill = (id: string) => call(`/bills/${encodeURIComponent(id)}`);

// What Billplz's callback (POST form) or redirect (billplz[...] query) says about a bill, if its
// X Signature checks out: HMAC-SHA256 over every field but x_signature as key+value (a redirect's
// "billplz[id]" counts as "billplzid"), sorted case-insensitively, joined by "|". null = not signed.
// A redirect doesn't say how much was paid (paidSen undefined).
export type SignedBill = { id: string; paid: boolean; paidSen?: number };
export function signedBill(fields: Iterable<[string, string]>, key = process.env.BILLPLZ_X_SIGNATURE_KEY): SignedBill | null {
  if (!key) return null;
  const f = new Map<string, string>();
  for (const [k, v] of fields) if (typeof v === "string") f.set(k.replace(/[[\]]/g, ""), v);
  const redirect = f.has("billplzid");
  const pre = redirect ? "billplz" : "";
  const sig = f.get(pre + "x_signature");
  const id = f.get(pre + "id");
  if (!sig || !id) return null;
  const source = [...f]
    .filter(([k]) => k !== pre + "x_signature" && (!redirect || k.startsWith("billplz")))
    .map(([k, v]) => k + v)
    .sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0))
    .join("|");
  const want = Buffer.from(createHmac("sha256", key).update(source).digest("hex"));
  const got = Buffer.from(sig.toLowerCase());
  if (want.length !== got.length || !timingSafeEqual(want, got)) {
    console.warn(`Billplz X Signature didn't match for bill ${id}; looking it up instead`);
    return null;
  }
  const paid = f.get(pre + "paid") === "true";
  const amount = f.get("paid_amount");
  return { id, paid, paidSen: !redirect && amount && /^\d+$/.test(amount) ? Number(amount) : undefined };
}

// Is the bill paid, and how much (sen)? Uses what Billplz signed when that answers it, and only
// otherwise looks the bill up: Billplz rate-limits lookups (100, or 10, per 5 minutes per account).
export async function billState(id: string, signed?: SignedBill | null): Promise<{ paid: boolean; paidSen: number }> {
  if (signed?.id === id && (!signed.paid || signed.paidSen !== undefined)) return { paid: signed.paid, paidSen: signed.paidSen ?? 0 };
  const b = await getBill(id);
  return { paid: b.paid, paidSen: b.paid_amount };
}

// Kills an unpaid bill. Throws if Billplz refuses (e.g. it was paid). A deleted bill still comes
// back as paid if the customer finishes paying on a page they already had open: the DB handles that.
export const deleteBill = (id: string) => call(`/bills/${encodeURIComponent(id)}`, { method: "DELETE" });

// ---- Payment Orders (v5): paying refunds out to a bank account. Signed with the X Signature key. ----
// Env: BILLPLZ_PAYOUT_COLLECTION_ID, BILLPLZ_X_SIGNATURE_KEY. The collection's callback_url is set in Billplz
// to <site>/api/refunds/callback.

export type PaymentOrder = { id: string; status: string; reference_id: string | null };

export const payoutEnabled = () =>
  !!(process.env.BILLPLZ_API_KEY && process.env.BILLPLZ_PAYOUT_COLLECTION_ID && process.env.BILLPLZ_X_SIGNATURE_KEY);

// HMAC-SHA512 over the values joined with no delimiter, in the order Billplz documents per endpoint.
const sign = (...parts: (string | number)[]) =>
  createHmac("sha512", process.env.BILLPLZ_X_SIGNATURE_KEY ?? "").update(parts.join("")).digest("hex");

async function payoutCall(path: string, init?: RequestInit): Promise<PaymentOrder> {
  const res = await fetch(root() + path, {
    ...init,
    headers: { Authorization: "Basic " + Buffer.from(process.env.BILLPLZ_API_KEY + ":").toString("base64") },
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = body?.error?.message;
    throw new Error((Array.isArray(m) ? m.join(", ") : m?.toString()) ?? `Billplz error ${res.status}`);
  }
  return body as PaymentOrder;
}

export function createPaymentOrder(p: { bankCode: string; account: string; name: string; amountSen: number; description: string; reference: string }) {
  const collection = process.env.BILLPLZ_PAYOUT_COLLECTION_ID!;
  const epoch = Math.floor(Date.now() / 1000);
  const form = new URLSearchParams({
    payment_order_collection_id: collection,
    bank_code: p.bankCode,
    bank_account_number: p.account,
    name: p.name.slice(0, 255),
    description: p.description.replace(/[^A-Za-z0-9 ]/g, " ").slice(0, 200),
    total: String(p.amountSen),
    reference_id: p.reference,
    epoch: String(epoch),
    checksum: sign(collection, p.account, p.amountSen, epoch),
  });
  return payoutCall("/v5/payment_orders", { method: "POST", body: form });
}

export function getPaymentOrder(id: string) {
  const epoch = Math.floor(Date.now() / 1000);
  return payoutCall(`/v5/payment_orders/${encodeURIComponent(id)}?epoch=${epoch}&checksum=${sign(id, epoch)}`);
}
