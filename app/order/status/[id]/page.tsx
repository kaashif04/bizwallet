import { billplzEnabled } from "@/lib/billplz";
import { seasonNow } from "@/lib/season";
import Status from "./Status";

export default function GuestOrderStatusPage({ params }: { params: { id: string } }) {
  return <Status id={params.id} billSplit={billplzEnabled() && process.env.BILL_SPLIT === "1"} season={seasonNow()} />;
}
