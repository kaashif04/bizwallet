import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { billplzEnabled } from "@/lib/billplz";
import { googleWalletEnabled } from "@/lib/google-wallet";
import { currencySymbol } from "@/lib/format";
import { DAYS, clock, klNow, openLabel, orderingStatus, type StoreHours } from "@/lib/hours";
import { retry, outletLogos, outletNames, pickupSlots, type Banner, type PickupOutlet } from "@/lib/guest-order";
import type { Place, Reward, Voucher } from "@/lib/places";
import BranchLogo from "@/components/order/BranchLogo";
import BannerCarousel from "@/components/order/BannerCarousel";
import { SeasonFall, SeasonPeek, SeasonScene } from "@/components/Season";
import { seasonNow } from "@/lib/season";
import RememberPlace from "@/components/order/RememberPlace";
import PointsCard from "@/components/store/PointsCard";
import DetailsNudge from "@/components/store/DetailsNudge";
import ChallengeCard, { type Challenge } from "@/components/store/ChallengeCard";
import InviteCard from "@/components/store/InviteCard";
import DishRails, { type Dish } from "@/components/store/DishRails";
import DealsRow from "@/components/order/DealsRow";
import PreorderCard from "@/components/order/PreorderCard";
import type { PreorderOffer } from "@/lib/preorder";
import type { Deal } from "@/lib/deals";
import NotificationBell from "@/components/customer/NotificationBell";
import { SectionTitle } from "@/components/customer/ui";
import { tableParam, tablePath } from "@/lib/table-return";

type Store = PickupOutlet & StoreHours & { ordering: boolean };

const sym = currencySymbol("MYR");
const money = (n: number) => `${sym}${Number(n).toFixed(2)}`;

// A restaurant's own home: what customers reach from the link the owner shares
// or a receipt QR (a table QR opens the table's menu instead). Order, offers, dishes, and (signed in) points,
// rewards and past orders here, and a way to scan a table for dine-in. Nothing
// links to other restaurants. ?rewards=1 opens the rewards sheet.
export default async function StorePage({
  params,
  searchParams,
}: {
  params: { outletId: string };
  searchParams: { rewards?: string; table?: string };
}) {
  if (!/^[0-9a-f-]{36}$/i.test(params.outletId)) notFound();
  const supabase = createClient();
  // Two rounds to the database, not seven: everything that only needs the store and the user goes in round two.
  const [{ data }, logos, { data: bannerData }, { data: dishData }, { data: auth }, { data: bookingCfg }, { data: deliveryInfo }, { data: dealData }, branchNames, { data: preorderData }, { data: menuData }] = await Promise.all([
    retry(() => supabase.rpc("guest_store", { p_outlet: params.outletId })),
    outletLogos(supabase),
    supabase.rpc("wallet_banners", { p_outlet: params.outletId }),
    supabase.rpc("guest_store_dishes", { p_outlet: params.outletId }),
    supabase.auth.getUser(),
    supabase.rpc("booking_config", { p_outlet: params.outletId }),
    supabase.rpc("guest_delivery_info", { p_outlet: params.outletId }), // null = no delivery here
    supabase.rpc("wallet_deals", { p_outlet: params.outletId }),
    outletNames(supabase),
    supabase.rpc("guest_preorder_offers", { p_outlet: params.outletId }), // [] = none open
    supabase.rpc("guest_get_menu", { p_outlet: params.outletId }), // what pickup can really order
  ]);
  const store = data as Store | null;
  if (!store) notFound();
  const raw = (dishData ?? { popular: [], mine: [] }) as { popular: Dish[]; mine: Dish[] };
  // The rails come from sales history, which includes counter-only sections (Sayur A1...). Keep what pickup's menu offers.
  const menuItems = (menuData as { items?: { id: string; image_url?: string | null }[] } | null)?.items ?? [];
  const orderable = new Set(menuItems.map((i) => i.id));
  const ok = (d: Dish) => !orderable.size || orderable.has(d.id); // menu failed to load: show as before
  const dishes = { popular: raw.popular.filter(ok), mine: raw.mine.filter(ok) };

  const canPickup = store.pickup && billplzEnabled();
  const canDeliver = canPickup && !!deliveryInfo;
  // Not delivering right now (but the branch does): say when, e.g. "Delivery 7am-12pm, 2pm-9pm".
  const di = deliveryInfo as { own_km?: number | null; own_now?: boolean; lalamove_now?: boolean; own_hours?: string[]; delivery_hours?: string[] } | null;
  const dHours = di && di.own_now === false && di.lalamove_now === false ? (di.own_hours?.length ? di.own_hours : di.delivery_hours) : null;
  const deliveryTimes = dHours?.length ? `Delivery ${dHours.map((w) => w.split("-").map(clock).join("-")).join(", ")}` : null;
  const kl = klNow();
  const status = openLabel(store.open_now, store.today, store.hours, kl);
  const todayIdx = (kl.getDay() + 6) % 7; // Monday = 0
  // Closed (or past last orders): pickup only for a later time (if the branch takes orders ahead), no delivery.
  const ordering = orderingStatus(store, kl);
  const closed = !!ordering && !ordering.open;

  const user = auth.user;
  const none = Promise.resolve({ data: null });
  // A real promise (a query builder would run again for each .then): the birthday lookup waits on it too.
  const programP = supabase.from("loyalty_programs").select("is_enabled,points_per_rm,birthday_reward_id,details_bonus_points").eq("company_id", store.company_id).maybeSingle().then((r) => r);
  const [
    { data: member },
    { data: rewardRows },
    { data: program },
    { data: birthdayGift },
    { data: joined },
    { data: challengeData },
    { data: account },
    { data: invite },
    { data: placeData },
    { data: voucherRows },
    { data: orders },
    { data: lastOrder },
    slots,
  ] = await Promise.all([
    user ? supabase.from("members").select("full_name,phone,date_of_birth,marketing_consent").maybeSingle() : none,
    supabase
      .from("loyalty_rewards")
      .select("id,company_id,name,description,points_cost,kind,value,outlet_id,menu_item_id")
      .eq("is_active", true)
      .eq("company_id", store.company_id)
      // This branch's rewards plus the all-branch ones.
      .or(`outlet_id.is.null,outlet_id.eq.${store.id}`)
      .order("sort_order")
      .order("points_cost"),
    programP,
    // The birthday treat (BizPos sends it in the birthday month to members who get offers).
    user
      ? programP.then(async ({ data: pr }): Promise<{ data: { name: string } | null }> =>
          pr?.birthday_reward_id ? await supabase.from("loyalty_rewards").select("name").eq("id", pr.birthday_reward_id).maybeSingle() : { data: null },
        )
      : none,
    // Answered this restaurant's offers question? Got the details bonus? (RLS: own rows.)
    user ? supabase.from("company_members").select("consent_at,details_bonus_at").eq("company_id", store.company_id).eq("member_id", user.id).maybeSingle() : none,
    user ? supabase.rpc("wallet_my_challenges", { p_company: store.company_id }) : none,
    // Set by BizPos when it has warned that points will expire on that date.
    user ? supabase.from("loyalty_accounts").select("points_warned_for").eq("company_id", store.company_id).eq("user_id", user.id).maybeSingle() : none,
    user ? supabase.rpc("wallet_referral_code", { p_company: store.company_id }) : none,
    user ? supabase.rpc("wallet_my_places") : none,
    user
      ? supabase
          .from("vouchers")
          // The reward's branch (a voucher is limited to it; the till enforces it) and dish (none = counter only).
          .select("id,company_id,code,title,created_at,status,kind,value,used_at,reward_id,expires_at,loyalty_rewards(outlet_id,menu_item_id)")
          .eq("user_id", user.id)
          .eq("company_id", store.company_id)
          .or(`status.eq.active,used_at.gte."${new Date(Date.now() - 30 * 86_400_000).toISOString()}"`)
          .order("created_at", { ascending: false })
      : none,
    user
      ? supabase
          .from("transactions")
          .select("id,status,total,table_label,created_at")
          .eq("member_id", user.id)
          .eq("outlet_id", store.id)
          .neq("status", "voided")
          .order("created_at", { ascending: false })
          .limit(3)
      : none,
    // Their last order from the app here, for "Order again" (RLS: own orders only).
    user
      ? supabase
          .from("guest_orders")
          .select("created_at, items")
          .eq("outlet_id", store.id)
          .eq("status", "accepted")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : none,
    canPickup && closed ? pickupSlots(supabase, store.id) : Promise.resolve([]),
  ]);
  const rewards = ((rewardRows ?? []) as (Reward & { outlet_id: string | null })[]).map((r) => ({
    ...r,
    outlet_name: r.outlet_id ? branchNames.get(r.outlet_id) ?? null : null,
    image_url: menuItems.find((i) => i.id === r.menu_item_id)?.image_url ?? null,
  }));
  // A staff login has no member row: none of the member parts show.
  const mine = <T,>(x: T) => (member ? x : null);
  const challenges = (Array.isArray(mine(challengeData)) ? challengeData : []) as Challenge[];
  const pointsExpire = member && account?.points_warned_for && account.points_warned_for >= kl.toISOString().slice(0, 10) ? account.points_warned_for : null;
  const ref = mine(invite) as { code: string; points: number; invited: number; rewarded: number } | null;
  type VRow = Voucher & { reward_id: string | null; loyalty_rewards: unknown };
  const vouchers = ((mine(voucherRows) ?? []) as unknown as VRow[]).map(({ loyalty_rewards: lr, ...v }) => {
    // PostgREST embeds a to-one as an object, but older typings say array: take either.
    const r = (Array.isArray(lr) ? lr[0] : lr) as { outlet_id: string | null; menu_item_id: string | null } | null;
    return {
      ...v,
      outlet_name: r?.outlet_id ? branchNames.get(r.outlet_id) ?? null : null,
      counter_only: v.kind === "free_item" && !r?.menu_item_id,
    };
  });
  const again = mine(lastOrder) as { created_at: string; items: { name: string; quantity: number }[] } | null;
  const place = ((mine(placeData) ?? []) as Place[]).find((p) => p.company_id === store.company_id) ?? null;
  const loyaltyOn = program?.is_enabled !== false;
  const ahead = slots.length > 0;
  const here = `/s/${store.id}`;
  const signIn = `/login?redirect=${encodeURIComponent(here)}`;
  const tableToken = tableParam(searchParams.table); // came from a table: offer the way back, no pickup bar
  const profileHref = tableToken ? `/customer/profile?table=${tableToken}` : "/customer/profile";
  const dishHref = canPickup ? `/order/p/${store.id}` : null;
  const carded = !!(loyaltyOn && member && place); // shows a points card
  const dealsRow = (
    <DealsRow
      deals={(dealData ?? []) as Deal[]}
      href={dishHref}
      scanHref={store.ordering ? `/scan?at=${encodeURIComponent(store.name)}` : null}
    />
  );

  const actions = [
    store.ordering && {
      href: `/scan?at=${encodeURIComponent(store.name)}`,
      label: "Scan QR",
      icon: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 8h3v3H8zM13 13h3v3h-3z",
    },
    (bookingCfg as { enabled?: boolean } | null)?.enabled && {
      href: `/booking?outlet=${store.id}`,
      label: "Book",
      icon: "M4 6h16v14H4zM4 10h16M8 4v4M16 4v4",
    },
    store.maps_url && { href: store.maps_url, label: "Directions", icon: "M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12ZM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z", external: true },
    store.phone && {
      href: `tel:${store.phone.replace(/\s/g, "")}`,
      label: "Call",
      icon: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z",
    },
  ].filter(Boolean) as { href: string; label: string; icon: string; external?: boolean }[];

  const season = seasonNow();

  return (
    <div className="min-h-dvh bg-ink-50">
      <RememberPlace outletId={store.id} />
      <main className={`mx-auto max-w-md ${!canPickup || tableToken ? "pb-16" : "pb-[calc(7.5rem+env(safe-area-inset-bottom))]"}`}>
        {/* Cover, logo, name, open now */}
        <header className="relative">
          {/* No photo: no empty block. The header shrinks to a bar for the buttons and the logo sits under it. */}
          <div className={`relative overflow-hidden ${store.cover_url ? "h-60" : "h-[calc(4.5rem+env(safe-area-inset-top))]"}`}>
            {store.cover_url && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={store.cover_url} alt="" className="h-full w-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/10" />
              </>
            )}
          </div>
          {season && <SeasonFall season={season} />}
          {/* After the falling flakes, so they pass behind the buttons. */}
          <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))]">
            {member ? (
              <>
                {tableToken ? <BackToTable href={tablePath(tableToken)} /> : <Avatar href={profileHref} member={member} email={user?.email} />}
                <span className="flex items-center gap-2">
                  {tableToken && <Avatar href={profileHref} member={member} email={user?.email} />}
                  <NotificationBell />
                </span>
              </>
            ) : (
              <>
                {tableToken ? <BackToTable href={tablePath(tableToken)} /> : <span />}
                <Link href={signIn} className="inline-flex h-11 items-center rounded-full bg-white px-4 text-sm font-bold text-ink-900 shadow-sm transition hover:bg-brand-100">
                  Sign in
                </Link>
              </>
            )}
          </div>
          <div className="relative px-4">
            <div className={`relative ${store.cover_url ? "-mt-10" : ""}`}>
              {season && <SeasonPeek season={season} />}
              <BranchLogo
                name={store.name}
                logoUrl={logos[store.id]}
                className="relative h-20 w-20 rounded-[1.5rem] text-3xl shadow-md ring-4 ring-ink-50"
              />
              {season && <SeasonScene season={season} />}
            </div>
            <h1 className="mt-3 text-[1.875rem] font-semibold leading-tight tracking-[-0.03em] text-ink-900">
              {member?.full_name ? `Hi ${member.full_name.trim().split(/\s+/)[0]}${(orders ?? []).length > 0 || again ? ", welcome back" : ""}` : store.name}
            </h1>
            <p className="mt-1 text-sm text-ink-500">{member?.full_name ? store.name : store.tagline}</p>
            {status && (
              <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-ink-700">
                <span className={`h-2 w-2 rounded-full ${status.open ? "bg-emerald-500" : "bg-ink-400"}`} aria-hidden="true" />
                {status.text}
              </p>
            )}
          </div>
        </header>

        <div className="mt-5 space-y-8 px-4">
          {/* Pre-orders are paid online: only once the branch can take payments. */}
          {billplzEnabled() && ((preorderData ?? []) as PreorderOffer[]).map((o, i) => <PreorderCard key={o.id} offer={o} outletId={store.id} first={i === 0} />)}

          {actions.length > 0 && (
            // Ordering lives in the bottom bar; these are the extras: one row of equal tiles, never an orphan on a second line.
            <nav aria-label="Quick actions" className="grid auto-cols-fr grid-flow-col gap-2">
              {actions.map((a) => (
                <a
                  key={a.label}
                  href={a.href}
                  {...(a.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  // One action alone is a slim row, not a tall empty tile.
                  className={`flex min-w-0 items-center justify-center whitespace-nowrap rounded-2xl bg-white px-1 text-center font-semibold leading-none text-ink-800 shadow-sm transition hover:bg-accent-50 active:scale-[0.97] ${
                    actions.length === 1 ? "h-12 gap-2 text-sm" : "h-[4.25rem] flex-col gap-1.5 text-[12px]"
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="h-6 w-6 text-accent-600" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={a.icon} />
                  </svg>
                  {a.label}
                </a>
              ))}
            </nav>
          )}

          {/* A member's card is the wallet, so it leads, above the offers. */}
          {carded && (
            <PointsCard
              place={place!}
              rewards={rewards}
              vouchers={vouchers}
              userId={user!.id}
              googleWallet={googleWalletEnabled() ? `/api/wallet/google?outlet=${store.id}` : undefined}
              open={!!searchParams.rewards}
              expireOn={pointsExpire}
            />
          )}

          {(bannerData ?? []).length > 0 && (
            // No carousel left (its hours just ended): no heading on its own either.
            <section className="[&:not(:has([aria-roledescription=carousel]))]:hidden">
              <SectionTitle>Offers</SectionTitle>
              <BannerCarousel banners={bannerData as Banner[]} branches={[store]} pickupOpen={canPickup} outletId={store.id} />
            </section>
          )}

          {/* Without a card, deals lead and the join card (what joining gets you) follows. A member's
              deals come further down, under Order again (each opens its dish or category). */}
          {!carded && dealsRow}

          {loyaltyOn && !carded && (
            <JoinCard signedIn={!!member} signIn={signIn} perRm={Number(program?.points_per_rm ?? 1)} rewards={rewards.slice(0, 3)} />
          )}

          {carded && challenges.map((c) => <ChallengeCard key={c.id} c={c} />)}

          {carded && (
            <DetailsNudge
              data={{ phone: member!.phone ?? "", dateOfBirth: member!.date_of_birth, marketingConsent: member!.marketing_consent }}
              place={{
                companyId: store.company_id,
                name: store.name,
                answered: place!.marketing_consent || !!joined?.consent_at,
                birthdayGift: birthdayGift?.name ?? null,
                bonus: joined?.details_bonus_at ? 0 : Number(program?.details_bonus_points ?? 0),
              }}
            />
          )}

          {ref && <InviteCard {...ref} outletId={store.id} storeName={store.name} />}

          {canPickup && again?.items?.length ? (
            // Pickup opens with this order in the cart (GuestOrder reads ?again=1).
            <Link
              href={`/order/p/${store.id}?again=1`}
              className="flex items-center gap-3 rounded-3xl bg-white p-4 shadow-sm transition active:scale-[0.98]"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5" />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold text-ink-900">Order again</span>
                <span className="block truncate text-sm text-ink-600">
                  {again.items.map((l) => (l.quantity > 1 ? `${l.quantity}× ${l.name}` : l.name)).join(", ")}
                </span>
              </span>
              <span className="shrink-0 text-sm font-bold text-brand-700">{canDeliver ? "Order ›" : "Pickup ›"}</span>
            </Link>
          ) : null}

          {carded && dealsRow}

          <DishRails mine={dishes.mine} popular={dishes.popular} href={dishHref} />

          {member && (orders ?? []).length > 0 && (
            <section>
              <SectionTitle href="/customer/orders" action="All orders">
                Your recent orders
              </SectionTitle>
              <ul className="divide-y divide-ink-100 overflow-hidden rounded-2xl bg-white">
                {orders!.map((o) => (
                  <li key={o.id}>
                    <Link href={`/customer/orders/${o.id}`} className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-ink-50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-ink-900">
                          {new Date(o.created_at).toLocaleDateString("en-MY", { timeZone: "Asia/Kuala_Lumpur", weekday: "short", day: "numeric", month: "short" })}
                        </span>
                        <span className="block truncate text-xs text-ink-500">
                          {o.table_label ? `Table ${o.table_label}` : "Counter or pickup"}
                          {o.status === "open" ? " · Open bill" : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-ink-900">{money(o.total)}</span>
                      <span aria-hidden="true" className="text-ink-500">›</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Hours and location */}
          {(store.hours || store.address) && (
            <section>
              <SectionTitle>Hours &amp; location</SectionTitle>
              <div className="divide-y divide-ink-100 overflow-hidden rounded-2xl bg-white">
                {store.hours && (
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3.5 text-sm">
                      <span className="font-bold text-ink-900">
                        Today{" "}
                        <span className="font-normal text-ink-600">
                          {store.hours[todayIdx] ? `${clock(store.hours[todayIdx]!.open)} – ${clock(store.hours[todayIdx]!.close)}` : "Closed"}
                        </span>
                        {store.hours[todayIdx] && store.last_order_at && (
                          <span className="block text-xs font-medium text-ink-500">Last orders {clock(store.last_order_at)}</span>
                        )}
                      </span>
                      <span aria-hidden="true" className="text-ink-500 transition group-open:rotate-90">›</span>
                    </summary>
                    <ul className="px-4 pb-3.5 text-sm">
                      {store.hours.map((d, i) => (
                        <li key={i} className={`flex justify-between py-1 ${i === todayIdx ? "font-bold text-ink-900" : "text-ink-600"}`}>
                          <span>{DAYS[i]}</span>
                          <span className="tabular-nums">{d ? `${clock(d.open)} – ${clock(d.close)}` : "Closed"}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {store.address && (
                  <a
                    href={store.maps_url ?? `https://maps.google.com/?q=${encodeURIComponent(store.address)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 px-4 py-3.5 text-sm text-ink-700 transition hover:bg-ink-50"
                  >
                    <span className="min-w-0 flex-1">{store.address}</span>
                    <span className="shrink-0 font-bold text-brand-700">Map ›</span>
                  </a>
                )}
              </div>
            </section>
          )}
        </div>
      </main>

      {canPickup && !tableToken && (
        // Fades the page out behind the buttons. Closed hours are already under the name, so not repeated here.
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md bg-gradient-to-t from-ink-50 from-60% to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6">
          {canDeliver && deliveryTimes && <p className="mx-auto mb-2 w-fit rounded-full bg-ink-50 px-3 py-1 text-center text-xs font-semibold text-ink-600 shadow-sm">{deliveryTimes}</p>}
          <div className="flex gap-2">
            <Link
              href={`/order/p/${store.id}`}
              className={`flex h-14 flex-1 items-center justify-center rounded-full text-base font-bold shadow-lg transition active:scale-[0.97] ${
                closed && !ahead ? "bg-white text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50" : "bg-brand-600 text-on hover:brightness-95"
              }`}
            >
              {closed ? (ahead ? "Pickup later" : "See the menu") : canDeliver ? "Pickup" : "Order pickup"}
            </Link>
            {canDeliver &&
              (closed && !di?.own_km ? (
                // No drivers while the kitchen is closed (an own rider still takes nearby orders for later).
                <span
                  aria-disabled="true"
                  className="flex h-14 flex-1 flex-col items-center justify-center rounded-full bg-ink-100 text-base font-bold leading-tight text-ink-500"
                >
                  Delivery
                  {ordering!.opens && <span className="text-xs font-medium">from {ordering!.opens}</span>}
                </span>
              ) : (
                // GuestOrder starts checkout on Delivery when the URL has ?delivery=1.
                <Link
                  href={`/order/p/${store.id}?delivery=1`}
                  className="flex h-14 flex-1 items-center justify-center rounded-full bg-white text-base font-bold text-brand-700 shadow-lg ring-1 ring-brand-200 transition hover:bg-accent-50 active:scale-[0.97]"
                >
                  {closed ? "Delivery later" : "Delivery"}
                </Link>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

function JoinCard({
  signedIn,
  signIn,
  perRm,
  rewards,
}: {
  signedIn: boolean;
  signIn: string;
  perRm: number;
  rewards: Reward[];
}) {
  return (
    <section className="overflow-hidden rounded-3xl bg-white">
      <div className="p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-700">Rewards here</p>
        <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-ink-900">
          Earn {perRm === 1 ? "1 point" : `${perRm} points`} for every {sym}1
        </h2>
        <p className="mt-1 text-sm text-ink-500">
          {signedIn ? "Your first order or receipt here starts your points." : "Free to join. Scan your receipt or order here to collect."}
        </p>
      </div>
      {rewards.length > 0 && (
        <ul className="divide-y divide-ink-100 border-t border-ink-100">
          {rewards.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="min-w-0">
                <span className="block font-semibold text-ink-900">{r.name}</span>
                {r.outlet_name && <span className="block text-xs text-ink-500">Only at {r.outlet_name}</span>}
              </span>
              <span className="shrink-0 tabular-nums text-ink-500">{r.points_cost.toLocaleString()} pts</span>
            </li>
          ))}
        </ul>
      )}
      {!signedIn && (
        <div className="p-4 pt-1">
          <Link
            href={signIn}
            className="flex h-12 w-full items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-on shadow-sm transition hover:brightness-95 active:scale-[0.97]"
          >
            Join free or sign in
          </Link>
        </div>
      )}
    </section>
  );
}


const pill = "inline-flex h-11 items-center rounded-full bg-white text-sm font-bold text-ink-900 shadow-sm transition hover:bg-brand-100 active:scale-[0.97]";

// The way back to the table the guest scanned: no new scan needed.
function BackToTable({ href }: { href: string }) {
  return (
    <Link href={href} className={`${pill} gap-1 pl-3 pr-4`}>
      <span aria-hidden="true">‹</span> Back to table
    </Link>
  );
}

function Avatar({ href, member, email }: { href: string; member: { full_name: string | null }; email?: string | null }) {
  return (
    <Link href={href} aria-label="My account" className={`${pill} w-11 justify-center text-base text-ink-700`}>
      {(member.full_name?.trim() || email || "U").charAt(0).toUpperCase()}
    </Link>
  );
}
