"use client";

import { useReducedMotion } from "framer-motion";
import { Mascot, type Pose } from "@/components/Mascot";

// A looping bun on a see-through background (public/mascot/<clip>.avif), so it sits on any page colour.
// Downloads only when shown. Reduced motion, or a browser without AVIF, gets the still pose.
export function MascotClip({ pose, clip = pose, className = "h-24 w-24" }: { pose: Pose; clip?: string; className?: string }) {
  const still = <Mascot pose={pose} className={`shrink-0 ${className}`} />;
  if (useReducedMotion()) return still;
  return (
    <picture className="contents">
      <source srcSet={`/mascot/${clip}.avif`} type="image/avif" className="hidden" />
      {still}
    </picture>
  );
}
