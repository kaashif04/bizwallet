import Link from "next/link";

// Every 404: a mistyped store link (/nosuchplace, /nosuchplace/order), a closed store address, a bad outlet id.
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-[1.25rem] bg-white text-brand-700 shadow-md">
        <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.4-4.4M9 9l4 4M13 9l-4 4" />
        </svg>
      </span>
      <h1 className="mt-5 text-2xl font-semibold text-slate-900">We can&apos;t find this restaurant</h1>
      <p className="mt-2 max-w-xs text-sm text-slate-600">
        The link may be mistyped or no longer in use. Ask the restaurant for its link, or scan the QR on your table.
      </p>
      <Link
        href="/scan"
        className="mt-6 rounded-full bg-brand-600 px-6 py-3 text-[15px] font-bold text-on shadow-sm transition hover:brightness-95 active:scale-[0.97]"
      >
        Scan a QR
      </Link>
    </main>
  );
}
