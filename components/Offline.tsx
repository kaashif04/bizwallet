"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";

// Lost signal: say so, instead of taps that seem to do nothing. Carts are kept on the phone.
export default function Offline() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const set = () => setOff(!navigator.onLine);
    set();
    window.addEventListener("online", set);
    window.addEventListener("offline", set);
    return () => {
      window.removeEventListener("online", set);
      window.removeEventListener("offline", set);
    };
  }, []);
  return (
    <AnimatePresence>
      {off && (
        <motion.p
          role="status"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          className="fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[80] mx-auto w-fit rounded-full bg-ink-900 px-4 py-2 text-sm font-semibold text-on shadow-lg"
        >
          No signal. Your cart is saved.
        </motion.p>
      )}
    </AnimatePresence>
  );
}
