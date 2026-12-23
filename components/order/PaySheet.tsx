"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useDragControls } from "framer-motion";
import { rm, signInLabel } from "@/lib/table-bill";
import SheetGrip, { sheetDrag } from "./SheetGrip";
import { useSheet } from "./useSheet";

export type Payer = { name: string; phone: string; email: string };

// How much of the page the on-screen keyboard covers: phones lay it over the page
// instead of shrinking it, so a bottom sheet has to move up by hand.
function useKeyboard() {
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const read = () => setCovered(v.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop)));
    v.addEventListener("resize", read);
    v.addEventListener("scroll", read);
    return () => {
      v.removeEventListener("resize", read);
      v.removeEventListener("scroll", read);
    };
  }, []);
  return covered;
}

const field = "w-full rounded-xl bg-ink-50 px-4 py-3 text-base text-ink-900 placeholder:text-ink-500";
const quiet = "flex h-12 w-full items-center justify-center rounded-full text-sm font-bold transition active:scale-[0.97]";

// Paying the bill: signed in, a confirmation. Signed out, sign in (points, no typing next
// time) or carry on as a guest with a name and phone number.
export default function PaySheet({
  amount,
  who,
  guest,
  points,
  signIn,
  payer,
  onPayer,
  error,
  paying,
  onPay,
  onClose,
}: {
  amount: number;
  who: string | null; // whose orders this pays for
  guest: boolean;
  points: number;
  signIn: string;
  payer: Payer;
  onPayer: (p: Payer) => void;
  error: string | null;
  paying: boolean;
  onPay: () => void;
  onClose: () => void;
}) {
  useSheet(onClose);
  const drag = useDragControls();
  const covered = useKeyboard();
  const [asGuest, setAsGuest] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Keyboard and screen reader users land in the sheet, stay in it, and go back to the button after.
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => from?.focus?.({ preventScroll: true });
  }, []);
  function trap(e: React.KeyboardEvent) {
    if (e.key !== "Tab" || !box.current) return;
    const all = Array.from(box.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input:not(:disabled)"));
    const [first, last] = [all[0], all[all.length - 1]];
    const at = document.activeElement;
    if (e.shiftKey ? at === first || at === box.current : at === last) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  }

  const payButton = (
    <button
      type={guest ? "submit" : "button"}
      onClick={guest ? undefined : onPay}
      disabled={paying}
      className="h-14 w-full rounded-full bg-brand-600 px-4 text-base font-bold text-on shadow-sm transition hover:brightness-95 active:scale-[0.97] disabled:opacity-60"
    >
      {paying ? "Opening payment…" : `Pay ${rm(amount)}`}
    </button>
  );
  const alert = error && (
    <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {error}
    </p>
  );

  return (
    <>
      <motion.div className="fixed inset-0 z-50 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pay-title"
        tabIndex={-1}
        onKeyDown={trap}
        style={{ bottom: covered, maxHeight: `calc(100dvh - ${covered}px - 0.5rem)` }}
        className="fixed inset-x-0 z-50 mx-auto max-w-md scroll-pb-24 overflow-y-auto overscroll-contain rounded-t-sheet bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-sheet outline-none"
        {...sheetDrag(drag, onClose)}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 32, stiffness: 340 }}
      >
        <SheetGrip drag={drag} />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 pt-1">
            <h2 id="pay-title" className="text-2xl font-semibold tabular-nums tracking-[-0.02em] text-ink-900" aria-live="polite">
              Pay {rm(amount)}
            </h2>
            {who && <p className="mt-0.5 break-words text-sm text-ink-500">{who}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink-100 text-ink-700 transition hover:bg-ink-200 active:scale-90"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>

        {!guest ? (
          <div className="mt-5 space-y-3">
            {alert}
            {payButton}
          </div>
        ) : !asGuest ? (
          <div className="mt-5">
            {/* A full page load: a client-side one would race the sheet closing its history entry. */}
            <a
              href={signIn}
              className="flex h-14 w-full items-center justify-center rounded-full bg-brand-600 px-4 text-base font-bold text-on shadow-sm transition hover:brightness-95 active:scale-[0.97]"
            >
              {signInLabel(points)}
            </a>
            <p className="mt-2 text-center text-sm text-ink-500">Faster checkout next time</p>
            <button type="button" onClick={() => setAsGuest(true)} className={`${quiet} mt-3 text-ink-700 hover:bg-ink-50`}>
              Continue as guest
            </button>
          </div>
        ) : (
          <form
            noValidate
            aria-label="Pay as a guest"
            onSubmit={(e) => {
              e.preventDefault();
              onPay();
            }}
            className="mt-4 space-y-2"
          >
            <input
              // Straight to what's missing: the keyboard opens on the first empty field.
              autoFocus={!payer.name}
              value={payer.name}
              onChange={(e) => onPayer({ ...payer, name: e.target.value })}
              maxLength={60}
              autoComplete="name"
              required
              id="payer-name"
              placeholder="Name"
              aria-label="Name"
              className={field}
            />
            <input
              autoFocus={!!payer.name && !payer.phone}
              value={payer.phone}
              onChange={(e) => onPayer({ ...payer, phone: e.target.value })}
              maxLength={20}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              id="payer-phone"
              placeholder="Phone number"
              aria-label="Phone number"
              className={field}
            />
            <input
              value={payer.email}
              onChange={(e) => onPayer({ ...payer, email: e.target.value })}
              maxLength={120}
              type="email"
              inputMode="email"
              autoComplete="email"
              id="payer-email"
              placeholder="Email (optional)"
              aria-label="Email (optional)"
              className={field}
            />
            {alert}
            {/* Always in view, also in the strip of screen a keyboard leaves. */}
            <div className="sticky bottom-0 -mx-5 bg-white px-5 py-2">{payButton}</div>
            <a href={signIn} className={`${quiet} text-brand-700`}>
              {signInLabel(points)}
            </a>
          </form>
        )}
      </motion.div>
    </>
  );
}
