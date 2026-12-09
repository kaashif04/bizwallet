// A visit challenge (BizPos loyalty_challenges) as a stamp card: one stamp per visit day.
export type Challenge = {
  id: string;
  title: string;
  visits_required: number;
  visits_done: number;
  window_days: number;
  ends_on: string | null;
  reward_name: string | null;
};

export default function ChallengeCard({ c }: { c: Challenge }) {
  const done = Math.min(c.visits_done, c.visits_required);
  const left = c.visits_required - done;
  const ends = c.ends_on
    ? new Date(`${c.ends_on}T00:00:00+08:00`).toLocaleDateString("en-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short" })
    : null;
  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm" aria-label={`${c.title}: ${done} of ${c.visits_required} visits`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-base font-bold text-ink-900">{c.title}</p>
        <p className="shrink-0 text-sm font-bold tabular-nums text-accent-600">
          {done}/{c.visits_required}
        </p>
      </div>
      {/* Up to 12 stamps; longer cards (13–50 visits) read better as a bar. */}
      {c.visits_required <= 12 ? (
        <ol className="mt-3 flex flex-wrap gap-2" aria-hidden="true">
          {Array.from({ length: c.visits_required }, (_, i) => (
            <li
              key={i}
              className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                i < done ? "bg-accent-600 text-on" : i === c.visits_required - 1 ? "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200" : "bg-ink-50 text-ink-400 shadow-well"
              }`}
            >
              {i < done ? (
                <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
              ) : i === c.visits_required - 1 ? (
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round">
                  <rect x="3" y="8" width="14" height="9" rx="1.5" />
                  <path d="M2 5.5h16V8H2zM10 5.5V17M10 5.5C8 2 5 3 6.5 5.5M10 5.5c2-3.5 5-2.5 3.5 0" />
                </svg>
              ) : (
                i + 1
              )}
            </li>
          ))}
        </ol>
      ) : (
        <span className="mt-3 block h-2 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
          <span className="block h-full rounded-full bg-accent-600" style={{ width: `${Math.max(3, (done / c.visits_required) * 100)}%` }} />
        </span>
      )}
      <p className="mt-3 text-sm text-ink-600">
        {left === 0
          ? `Done! ${c.reward_name ?? "Your reward"} is in your vouchers.`
          : `${left} more visit${left > 1 ? "s" : ""} for ${c.reward_name ?? "a reward"}`}
        {left > 0 && <span className="text-ink-500"> · within {c.window_days} days{ends ? `, by ${ends}` : ""}</span>}
      </p>
    </section>
  );
}
