import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currencySymbol } from "@/lib/format";
import { outletNames } from "@/lib/guest-order";
import { currentPlace } from "@/lib/place-server";
import type { Place } from "@/lib/places";
import ActiveOrders from "@/components/customer/ActiveOrders";
import { Mascot } from "@/components/Mascot";
import { PageHeader, SectionTitle, screen } from "@/components/customer/ui";
import { tableParam, tablePath } from "@/lib/table-return";

// BizEazy POS transaction_status: open | completed | voided | refunded
const STATUS_META: Record<string, { label: string; cls: string }> = {
  open: { label: "Open bill", cls: "bg-amber-50 text-amber-700" },
  completed: { label: "Paid", cls: "bg-emerald-50 text-emerald-700" },
  voided: { label: "Voided", cls: "bg-rose-50 text-rose-700" },
  refunded: { label: "Refunded", cls: "bg-ink-100 text-ink-600" },
};

export default async function OrdersListPage({ searchParams }: { searchParams: { table?: string } }) {
  const tableToken = tableParam(searchParams.table);
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Every bill this member took part in (linked to them, a round they ordered,
  // or a share they paid in the app) at this phone's restaurant and its sister
  // branches. Other restaurants stay out of sight.
  const names = outletNames(supabase);
  const [{ data: rows }, { data: placeData }, here] = await Promise.all([
    supabase.rpc("wallet_my_bills"),
    supabase.rpc("wallet_my_places"),
    currentPlace(supabase),
  ]);
  const branches = new Set(
    ((placeData ?? []) as Place[]).filter((p) => p.company_id === here?.company_id).flatMap((p) => p.branches.map((b) => b.id))
  );
  if (here) branches.add(here.id);

  const orders = (rows ?? []) as {
    id: string;
    status: string;
    total: number;
    table_label: string | null;
    created_at: string;
    outlet_id: string;
    you_paid: number;
    shared: boolean;
  }[];
  const mine = orders.filter((o) => branches.has(o.outlet_id));
  const nameMap = await names;
  const outletName = (o: { outlet_id: string }) => nameMap.get(o.outlet_id) ?? "Restaurant";
  const sym = currencySymbol("MYR");

  return (
    <div className="min-h-dvh bg-ink-50">
      <div className={screen}>
        <PageHeader title="My orders" subtitle={here ? `Every bill at ${here.name}` : undefined} back={tableToken ? tablePath(tableToken) : "/customer/profile"} backLabel={tableToken ? "Back to table" : undefined} />

        <div className="mb-8">
          <ActiveOrders names={Object.fromEntries(nameMap)} outletId={here?.id} />
        </div>

        <SectionTitle>Past orders</SectionTitle>
        {mine.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl bg-white p-10 text-center text-sm text-ink-500">
            <Mascot pose="empty" className="mb-2 h-32 w-32" />
            No orders yet. Scan the QR on your table to order.
          </div>
        ) : (
          <ul className="divide-y divide-ink-100 overflow-hidden rounded-3xl bg-white">
            {mine.map((o) => {
              const meta = STATUS_META[o.status] ?? STATUS_META.open;
              return (
                <li key={o.id}>
                  <Link
                    href={`/customer/orders/${o.id}`}
                    className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-ink-50 active:bg-ink-50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink-900">{outletName(o)}</span>
                      <span className="block truncate text-xs text-ink-500">
                        {new Date(o.created_at).toLocaleString("en-MY", {
                          timeZone: "Asia/Kuala_Lumpur",
                          day: "numeric",
                          month: "short",
                          ...(o.created_at.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: "numeric" }),
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                        {o.table_label ? ` · Table ${o.table_label}` : " · Pickup"}
                        {o.shared ? " · Shared table" : ""}
                        {Number(o.you_paid) > 0 ? ` · You paid ${sym}${Number(o.you_paid).toFixed(2)}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold tabular-nums text-ink-900">
                        {sym}
                        {Number(o.total).toFixed(2)}
                      </span>
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-2xs font-bold ${meta.cls}`}>
                        {meta.label}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
