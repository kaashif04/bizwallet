"use client";

import { useEffect, useState } from "react";
import { AnimatePresence } from "framer-motion";
import ProfileCompletionSheet, {
  missingSteps,
  type ProfileCompletionData,
  type SheetPlace,
} from "@/components/customer/ProfileCompletionSheet";

const LATER_KEY = "bw_details_later";
const LATER_DAYS = 14;

// Under a member's points card: asks for what's missing (phone, birthday, this
// restaurant's offers) one question at a time. "Not now" hides it for two weeks.
export default function DetailsNudge({ data, place }: { data: ProfileCompletionData; place: SheetPlace }) {
  const [hidden, setHidden] = useState(true); // until localStorage is read, so it doesn't flash
  const [open, setOpen] = useState(false);
  const missing = missingSteps(data, place);

  useEffect(() => {
    const until = Number(localStorage.getItem(LATER_KEY) ?? 0);
    setHidden(Date.now() < until);
  }, []);

  if (!missing.length || hidden) return null;

  const gift = place.birthdayGift && missing.includes("dateOfBirth");
  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm">
      <p className="text-base font-bold text-ink-900">
        {place.bonus > 0
          ? `Get ${place.bonus.toLocaleString()} points for your details`
          : gift
            ? `Get ${place.birthdayGift} on your birthday`
            : `Get more from ${place.name}`}
      </p>
      <p className="mt-1 text-sm text-ink-600">
        {[
          missing.includes("phone") && "your phone for order updates",
          missing.includes("dateOfBirth") && "your birthday for a treat",
          missing.includes("companyConsent") && "their offers",
        ]
          .filter(Boolean)
          .join(", ")
          .replace(/^./, (c) => c.toUpperCase())}
        . Takes 20 seconds.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="h-10 flex-1 rounded-full bg-brand-600 text-sm font-bold text-on transition hover:brightness-95 active:scale-[0.98]"
        >
          Add details
        </button>
        <button
          type="button"
          onClick={() => {
            localStorage.setItem(LATER_KEY, String(Date.now() + LATER_DAYS * 86_400_000));
            setHidden(true);
          }}
          className="h-10 rounded-full px-4 text-sm font-bold text-ink-600 transition hover:bg-ink-50"
        >
          Not now
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <ProfileCompletionSheet data={data} place={place} onClose={() => setOpen(false)} onSaved={() => setOpen(false)} />
        )}
      </AnimatePresence>
    </section>
  );
}
