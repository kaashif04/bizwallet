"use client";

import { useEffect, useState } from "react";
import { klMinutes } from "./hours";

// Malaysia's time in minutes since midnight, kept current so offers start and end on screen.
export function useKlMinutes() {
  const [now, setNow] = useState(() => klMinutes());
  useEffect(() => {
    const tick = () => setNow(klMinutes());
    tick();
    const t = window.setInterval(tick, 5_000); // same minute = no re-render
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}
