import type { Metadata } from "next";

export const metadata: Metadata = { title: "Refund policy · BizEazy Order" };

// Public page for Billplz (and customers). Wording follows how the app already behaves: prepaid pickup/delivery, booking deposits with a free-cancel window.
const rules: [string, string][] = [
  ["When you get a refund", "The restaurant cancels or can't make your order, an item is sold out after you've paid, the order is wrong or missing items, or you were charged twice."],
  ["Pickup and delivery orders", "Once the kitchen has started preparing your food we can't refund a change of mind. If something is wrong with the order, tell the restaurant right away and they will fix it or refund the affected items."],
  ["Table bookings", "A booking deposit is refunded in full if you cancel before the free-cancellation time shown when you book. After that time the deposit is kept. If the restaurant cancels, you always get it back."],
  ["How it is paid back", "Refunds go back to the bank account or payment method you paid with, within 7 working days. For some refunds we will ask you for your bank details on a secure page."],
  ["How to ask", "Contact the restaurant you ordered from, quoting your order or booking reference. You can also call our support line on 011-6936 6257."],
];

export default function RefundPolicy() {
  return (
    <main className="mx-auto max-w-md px-6 py-10">
      <h1 className="text-2xl font-bold text-ink-900">Refund policy</h1>
      <p className="mt-2 text-sm text-ink-600">BizEazy Order, operated by Ya Barr Solutions Sdn Bhd. Payments are processed by Billplz.</p>
      <div className="mt-6 space-y-5">
        {rules.map(([h, t]) => (
          <section key={h}>
            <h2 className="text-base font-semibold text-ink-900">{h}</h2>
            <p className="mt-1 text-[15px] leading-relaxed text-ink-700">{t}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
