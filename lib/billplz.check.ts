import { createHmac } from "crypto";
import { signedBill } from "./billplz";
// Run: npx tsx lib/billplz.check.ts (prints "ok"; a failed assert prints why).
const key = "S-s7b4yWpp9h7rrkNM1i3Z_g"; // Billplz docs' sample key
// Docs' redirect example, as the browser sends it (plus our own params, which aren't signed).
const q = new URLSearchParams("token=abc&billplz[id]=zq0tm2wc&billplz[paid]=true&billplz[paid_at]=2018-09-27%2015%3A15%3A09%20%2B0800&billplz[x_signature]=4aab095fe5a39b1d534500988f9a0cb085cd1b6d5bbb55dd4e02ea6fa102b47b");
const r = signedBill(q, key);
console.assert(r?.id === "zq0tm2wc" && r.paid && r.paidSen === undefined, "redirect example", r);
q.set("billplz[paid]", "false");
console.assert(signedBill(q, key) === null, "tampered redirect accepted");
// Callback shape: sign it ourselves the documented way, then check paid_amount comes through and tampering fails.
const cb: Record<string, string> = { id: "zq0tm2wc", collection_id: "yhx5t1pp", paid: "true", state: "paid", amount: "100", paid_amount: "100", due_at: "2018-9-27", email: "a@b.co", mobile: "", name: "TESTER", url: "http://x/bills/zq0tm2wc", paid_at: "2018-09-27 15:15:09 +0800" };
const src = Object.entries(cb).map(([k, v]) => k + v).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())).join("|");
console.assert(src.startsWith("amount100|collection_idyhx5t1pp|due_at2018-9-27|emaila@b.co|idzq0tm2wc|mobile|nameTESTER|paid_amount100|paid_at"), src);
const signed = { ...cb, x_signature: createHmac("sha256", key).update(src).digest("hex") };
const c = signedBill(Object.entries(signed), key);
console.assert(c?.paid === true && c.paidSen === 100, "callback", c);
console.assert(signedBill(Object.entries({ ...signed, paid_amount: "1" }), key) === null, "tampered callback accepted");
console.assert(signedBill(Object.entries(signed), "") === null, "no key must mean unsigned");
console.log("ok");
