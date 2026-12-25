import Link from "next/link";
import { notFound } from "next/navigation";
import { CartProvider } from "@/components/order/cart-context";
import GuestOrder from "@/components/order/GuestOrder";
import Preorder from "@/components/order/Preorder";
import { billplzEnabled } from "@/lib/billplz";
import { createClient } from "@/lib/supabase/server";
import { retry, pickupSlots, type GuestMenu } from "@/lib/guest-order";
import { loadStore, orderingStatus } from "@/lib/hours";
import { seasonNow } from "@/lib/season";

// Pickup pre-order (no table). Only works when the outlet enabled pickup in
// BizEazy POS, and only once online payment is set up (pickup is paid first).
export default async function PickupOrderPage({ params, searchParams }: { params: { outletId: string }; searchParams: { preorder?: string } }) {
  // /order/p/a1bistro: not an outlet id, so the not-found page rather than a database error.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.outletId)) notFound();
  if (!billplzEnabled()) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
        <h1 className="text-2xl text-ink-900">Pickup is coming soon</h1>
        <p className="mt-2 max-w-xs text-sm text-ink-500">
          You&apos;ll be able to order ahead and pay online here shortly. For now, scan the QR on your table to order.
        </p>
        <Link
          href={`/s/${params.outletId}`}
          className="mt-6 rounded-full bg-brand-600 px-6 py-3 text-sm font-bold text-on shadow-sm transition hover:brightness-95 active:scale-[0.97]"
        >
          Back to the restaurant
        </Link>
      </main>
    );
  }
  // Fetched with the page so the menu shows on arrival (GuestOrder retries from the phone if not).
  const supabase = createClient();
  // A pre-order offer (?preorder=<offer id>, or /<store>/preorder: its first offer): its own page and cart.
  if (searchParams.preorder !== undefined) {
    const { data } = await retry(() => supabase.rpc("guest_get_menu", { p_outlet: params.outletId }));
    return (
      <CartProvider storageKey={`bw_cart:pre:${params.outletId}`}>
        <Preorder outletId={params.outletId} offerId={searchParams.preorder || null} initialMenu={(data as GuestMenu | null) ?? null} />
      </CartProvider>
    );
  }
  const [{ data }, store] = await Promise.all([
    retry(() => supabase.rpc("guest_get_menu", { p_outlet: params.outletId })),
    loadStore(supabase, params.outletId),
  ]);
  // Closed now: browse, and order for a later pickup time if the branch takes them.
  const status = store && orderingStatus(store);
  const closed =
    status && !status.open
      ? { text: status.text, opens: status.opens ?? null, ahead: (await pickupSlots(supabase, params.outletId)).length > 0 }
      : null;
  return (
    <CartProvider storageKey={`bw_cart:p:${params.outletId}`}>
      <GuestOrder outletId={params.outletId} initialMenu={(data as GuestMenu | null) ?? null} closed={closed} prepMinutes={store?.prep_minutes ?? null} season={seasonNow()} />
    </CartProvider>
  );
}
