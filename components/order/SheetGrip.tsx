"use client";

import type { DragControls } from "framer-motion";

// The top strip of a bottom sheet: drag it down to close, plus an × when the sheet has no other way out.
// The strip is the only drag target, so lists inside the sheet still scroll.
export default function SheetGrip({ drag, onClose }: { drag: DragControls; onClose?: () => void }) {
  return (
    <div className="relative flex touch-none justify-center pb-2 pt-3" onPointerDown={(e) => drag.start(e)}>
      <span className="h-1.5 w-12 rounded-full bg-slate-200" />
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label="Close"
          className="absolute right-3 top-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200 active:scale-90"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      )}
    </div>
  );
}

// Drag props for the sheet's motion.div: follows the finger down, closes past 100px or on a flick.
export const sheetDrag = (drag: DragControls, onClose: () => void) => ({
  drag: "y" as const,
  dragListener: false,
  dragControls: drag,
  dragConstraints: { top: 0, bottom: 0 },
  dragElastic: { top: 0, bottom: 0.6 },
  onDragEnd: (_: unknown, info: { offset: { y: number }; velocity: { y: number } }) => {
    if (info.offset.y > 100 || info.velocity.y > 500) onClose();
  },
});
