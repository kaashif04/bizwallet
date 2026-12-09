"use client";

import { useState } from "react";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { loadContact, phoneOk } from "@/lib/guest-order";
import { useSheet } from "@/components/order/useSheet";
import SheetGrip, { sheetDrag } from "@/components/order/SheetGrip";

const TODAY = new Date().toISOString().slice(0, 10);

const inputClass =
  "w-full rounded-xl border border-slate-200 px-4 py-3 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30";

// Only what a restaurant needs to reach you and treat you on your birthday (PDPA:
// collect no more than that). Gender, diet and address are no longer asked.
export type ProfileCompletionData = {
  phone: string;
  dateOfBirth: string | null;
  marketingConsent: boolean | null;
};

type FieldKey = "phone" | "dateOfBirth" | "marketingConsent" | "companyConsent";

const DB_COLUMN = { phone: "phone", dateOfBirth: "date_of_birth", marketingConsent: "marketing_consent" } as const;

// Asked from a restaurant's page: its offers (company consent) instead of BizEazy news.
// answered: they've said yes or no to its offers before (company_members.consent_at), so it isn't asked again.
export type SheetPlace = { companyId: string; name: string; answered: boolean; birthdayGift: string | null; bonus: number };

export function missingSteps(data: ProfileCompletionData, place?: SheetPlace): FieldKey[] {
  const steps: FieldKey[] = [];
  if (!data.phone) steps.push("phone");
  if (!data.dateOfBirth) steps.push("dateOfBirth"); // set once: the sheet never re-asks it
  if (place) {
    if (!place.answered) steps.push("companyConsent");
  } else if (data.marketingConsent === null) steps.push("marketingConsent");
  return steps;
}

function copy(field: FieldKey, place?: SheetPlace): { question: string; hint?: string } {
  switch (field) {
    case "phone":
      return { question: "What's your phone number?", hint: "For order updates and receipts." };
    case "dateOfBirth":
      return {
        question: "When's your birthday?",
        hint: place?.birthdayGift
          ? `${place.name} gives you ${place.birthdayGift} in your birthday month, if you get their offers.`
          : "For birthday treats from restaurants that give them. You can't change it later.",
      };
    case "marketingConsent":
      return { question: "Want news and updates from BizEazy Wallet?", hint: "Offers from each restaurant are set in Promotions." };
    case "companyConsent":
      return {
        question: `Get offers from ${place?.name}?`,
        hint: "Deals and birthday treats, in this app. Turn them off anytime in Promotions.",
      };
  }
}

export default function ProfileCompletionSheet({
  data,
  place,
  onClose,
  onSaved,
}: {
  data: ProfileCompletionData;
  place?: SheetPlace;
  onClose: () => void;
  onSaved: () => void;
}) {
  const drag = useDragControls();
  useSheet(onClose);
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  // Fixed at open time — only fields not yet filled get a turn in the wizard.
  const [steps] = useState<FieldKey[]>(() => missingSteps(data, place));
  const [stepIndex, setStepIndex] = useState(0);
  const [finished, setFinished] = useState(steps.length === 0);

  const [phone, setPhone] = useState(() => data.phone || (typeof window === "undefined" ? "" : loadContact()?.mobile ?? ""));
  const [dob, setDob] = useState(data.dateOfBirth ?? "");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(0);

  const currentField = steps[stepIndex];

  function advance() {
    setError(null);
    if (stepIndex + 1 >= steps.length) {
      setFinished(true);
    } else {
      setStepIndex((i) => i + 1);
    }
  }

  function skip() {
    advance();
  }

  async function commit(field: FieldKey, value: string | boolean | null, filled: boolean) {
    if (!filled) {
      advance();
      return;
    }
    setSaving(true);
    setError(null);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSaving(false);
      setError("Please sign in again.");
      return;
    }
    const { error: saveErr } =
      field === "companyConsent"
        ? // The exact question shown is kept with the answer (PDPA consent record).
          await supabase.rpc("set_company_consent", {
            p_company: place!.companyId,
            p_consent: value === true,
            p_wording: `${copy(field, place).question} ${copy(field, place).hint}`,
          })
        : await supabase
            .from("members")
            .update({ [DB_COLUMN[field]]: value })
            .eq("id", user.id);
    setSaving(false);
    if (saveErr) {
      setError(saveErr.message);
      return;
    }
    setSaved((n) => n + 1);
    advance();
  }

  function continueCurrent() {
    switch (currentField) {
      case "phone":
        return commit("phone", phone.trim() || null, !!phone.trim());
      case "dateOfBirth":
        return commit("dateOfBirth", dob || null, !!dob);
    }
  }

  function finish() {
    if (saved > 0) router.refresh();
    onSaved();
  }

  const isContinueEnabled = (() => {
    switch (currentField) {
      case "phone":
        return phoneOk(phone);
      case "dateOfBirth":
        return dob.length > 0;
      default:
        return false;
    }
  })();

  return (
    <>
      <motion.div
        className="fixed inset-0 z-50 bg-black/50"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[88dvh] max-w-md overflow-y-auto overscroll-contain rounded-t-sheet bg-white pb-[env(safe-area-inset-bottom)] shadow-sheet"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 34, stiffness: 380 }}
        {...sheetDrag(drag, onClose)}
      >
        <SheetGrip drag={drag} />

        <div className="relative px-5 pb-8 pt-3">

          {!finished ? (
            <>
              <div className="flex items-center justify-between">
                <button type="button" onClick={onClose} className="-ml-2 h-10 rounded-full px-2 text-sm font-semibold text-slate-600 active:bg-slate-100">
                  Close
                </button>
                <span className="text-xs font-semibold text-slate-500">
                  {stepIndex + 1} of {steps.length}
                </span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-600"
                  initial={false}
                  animate={{ width: `${(stepIndex / steps.length) * 100}%` }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={currentField}
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -24 }}
                  transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                  className="mt-5"
                >
                  <h2 className="text-lg font-bold text-slate-900">{copy(currentField, place).question}</h2>
                  {copy(currentField, place).hint && (
                    <p className="mt-1 text-sm text-slate-500">{copy(currentField, place).hint}</p>
                  )}

                  {error && (
                    <p className="mt-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</p>
                  )}

                  <div className="mt-4">
                    {currentField === "phone" && (
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+60 12-345 6789"
                        inputMode="tel"
                        autoFocus
                        className={inputClass}
                      />
                    )}
                    {currentField === "dateOfBirth" && (
                      <input
                        type="date"
                        value={dob}
                        onChange={(e) => setDob(e.target.value)}
                        max={TODAY}
                        autoFocus
                        className={inputClass}
                      />
                    )}
                    {(currentField === "marketingConsent" || currentField === "companyConsent") && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => commit(currentField, true, true)}
                          className="rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-600 transition hover:border-brand-300 disabled:opacity-60"
                        >
                          Yes, sign me up
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => commit(currentField, false, true)}
                          className="rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-600 transition hover:border-brand-300 disabled:opacity-60"
                        >
                          No thanks
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>

              <div className="mt-6 flex gap-2">
                <button
                  type="button"
                  onClick={skip}
                  disabled={saving}
                  className="flex-1 rounded-2xl border border-slate-200 px-5 py-3.5 text-sm font-semibold text-slate-600 disabled:opacity-60"
                >
                  Skip for now
                </button>
                {currentField !== "marketingConsent" && currentField !== "companyConsent" && (
                  <button
                    type="button"
                    onClick={continueCurrent}
                    disabled={saving || !isContinueEnabled}
                    className="flex-1 rounded-2xl bg-brand-600 px-5 py-3.5 text-sm font-semibold text-on shadow-sm disabled:opacity-60"
                  >
                    {saving ? "Saving…" : "Continue"}
                  </button>
                )}
              </div>
            </>
          ) : (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="py-4 text-center"
            >
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 shadow-well">
                <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </span>
              <h2 className="mt-3 text-lg font-bold text-slate-900">All done</h2>
              <p className="mt-1 text-sm text-slate-500">
                {saved > 0 ? "Thanks, your details are saved." : "Come back anytime to add more details."}
              </p>
              <button
                type="button"
                onClick={finish}
                className="mt-6 w-full rounded-2xl bg-brand-600 px-5 py-3.5 text-sm font-semibold text-on shadow-sm"
              >
                Done
              </button>
            </motion.div>
          )}
        </div>
      </motion.div>
    </>
  );
}
