"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Where to land after auth: the ?redirect= set by middleware or the guest
// order page (same-origin paths only), else "/": middleware sends members to the
// restaurant this phone came from, or their own last one, or the scanner.
function nextPath(): string {
  const r = new URLSearchParams(window.location.search).get("redirect");
  return r && r.startsWith("/") && !r.startsWith("//") ? r : "/";
}

// Google's own sign-in button (Google Identity Services): the account picker says
// "continue to <our address>" instead of Supabase's, and the page never leaves.
// Client id is public. ponytail: GIS only on hosts listed as Authorized JavaScript
// origins in Google Cloud; add a host there and here together. Elsewhere the old
// redirect sign-in stays.
const GOOGLE_ID = "438736335982-6sgahehsjpt0jh8jpkml58g0ins4b6kd.apps.googleusercontent.com";
const GIS_HOSTS = ["bizeazy-order.yabarr.com", "bizeazy-wallet.yabarr.com", "localhost:3000"];

function loadGsi(): Promise<void> {
  return new Promise((ok, bad) => {
    if ((window as any).google?.accounts?.id) return ok();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => ok();
    s.onerror = bad;
    document.head.appendChild(s);
  });
}

export default function CustomerLogin() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const gBox = useRef<HTMLDivElement>(null);
  const [gis, setGis] = useState(false);

  useEffect(() => {
    if (!GIS_HOSTS.includes(window.location.host)) return;
    let dead = false;
    let ro: ResizeObserver | undefined;
    // Raw nonce goes to Supabase, its SHA-256 to Google; Supabase checks they match.
    const raw = btoa(String.fromCharCode(...Array.from(crypto.getRandomValues(new Uint8Array(24)))));
    (async () => {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
      const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
      await loadGsi();
      const box = gBox.current;
      if (dead || !box) return;
      const id = (window as any).google.accounts.id;
      id.initialize({
        client_id: GOOGLE_ID,
        nonce: hashed,
        callback: async ({ credential }: { credential: string }) => {
          setError(null);
          setInfo(null);
          setLoading(true);
          const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: credential, nonce: raw });
          if (error) {
            setLoading(false);
            return setError(error.message);
          }
          // Same as /auth/callback: Google sign-ups carry no app metadata.
          await supabase.rpc("ensure_member");
          router.push(nextPath());
          router.refresh();
        },
      });
      // Same rule as layout.tsx: a pinned Light/Dark wins, else the phone's setting.
      const pinned = document.documentElement.dataset.theme;
      const dark = pinned ? pinned === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      id.renderButton(box, {
        theme: dark ? "filled_black" : "outline",
        size: "large",
        shape: "pill",
        text: "continue_with",
        logo_alignment: "center",
        width: Math.min(400, box.clientWidth),
      });
      // Google draws nothing (0 px) for an origin it doesn't allow: keep the
      // redirect button until its button really has a size.
      const frame = box.querySelector("iframe");
      if (!frame) return;
      ro = new ResizeObserver(() => setGis(frame.offsetHeight > 0));
      ro.observe(frame);
    })().catch(() => {}); // script blocked: the redirect button stays
    return () => {
      dead = true;
      ro?.disconnect();
    };
  }, [supabase, router]);

  function reset() {
    setError(null);
    setInfo(null);
  }

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    reset();
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);
    if (error) return setError(error.message);
    router.push(nextPath());
    router.refresh();
  }

  async function handleEmailSignUp(e: React.FormEvent) {
    e.preventDefault();
    reset();
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        // Stored on auth.users.raw_user_meta_data — the Phase-1 trigger reads
        // these to provision the profile (and the wallet + loyalty account).
        data: { full_name: fullName, app: "bizwallet" },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath())}`,
      },
    });
    setLoading(false);
    if (error) return setError(error.message);

    // Email confirmation OFF -> a session is returned, go straight in.
    if (data.session) {
      router.push(nextPath());
      router.refresh();
      return;
    }
    // Confirmation ON -> the account exists but must be verified by email first.
    setInfo("Account created! Check your email to confirm, then sign in.");
    setMode("signin");
  }

  async function handleGoogle() {
    reset();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath())}` },
    });
    if (error) setError(error.message);
  }

  async function handleForgotPassword() {
    reset();
    if (!email || !email.includes("@")) {
      return setError('Enter your email above first, then tap "Forgot password?".');
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/auth/reset`,
    });
    setLoading(false);
    if (error) return setError(error.message);
    setInfo("Password reset link sent. Check your email.");
  }

  return (
    <div className="rounded-3xl bg-white p-6 shadow-md sm:p-8">
      {/* Brand */}
      <div className="mb-7 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="BizEazy Order" className="mx-auto h-14 w-14 rounded-2xl shadow-md" />
        <h1 className="mt-5 text-2xl tracking-[-0.03em] text-ink-900">
          Welcome to BizEazy Order
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {mode === "signup"
            ? "Free account. Earn points at every restaurant you visit."
            : "Sign in to your wallet and rewards"}
        </p>
      </div>

      {/* Google */}
      <div ref={gBox} className={`flex justify-center [color-scheme:light] ${gis ? "" : "h-0 overflow-hidden"}`} />
      {!gis && (
      <button
        type="button"
        onClick={handleGoogle}
        className="flex w-full items-center justify-center gap-3 rounded-full border-2 border-slate-100 bg-white px-4 py-3 text-[15px] font-bold text-slate-800 transition hover:bg-slate-50 active:scale-[0.98]"
      >
        <GoogleIcon />
        Continue with Google
      </button>
      )}

      <div className="my-6 flex items-center gap-4">
        <div className="h-px flex-1 bg-slate-200" />
        <span className="text-xs font-medium uppercase tracking-wider text-ink-500">
          or
        </span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      {/* Banners */}
      {error && <Banner tone="error">{error}</Banner>}
      {info && <Banner tone="info">{info}</Banner>}

      {/* Email / password */}
      <form
        onSubmit={mode === "signup" ? handleEmailSignUp : handleEmailLogin}
        className="space-y-3"
      >
        {mode === "signup" && (
          <Field
            label="Full name"
            type="text"
            autoComplete="name"
            placeholder="Your name"
            value={fullName}
            onChange={setFullName}
            required
          />
        )}
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={setEmail}
          required
        />
        <Field
          label="Password"
          type="password"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          placeholder={mode === "signup" ? "At least 6 characters" : "Your password"}
          value={password}
          onChange={setPassword}
          required
        />
        {mode === "signin" && (
          <button
            type="button"
            onClick={handleForgotPassword}
            className="-mt-1 ml-auto block min-h-11 py-2 text-right text-xs font-medium text-slate-500 transition hover:text-brand-600"
          >
            Forgot password?
          </button>
        )}
        <PrimaryButton loading={loading}>
          {mode === "signup" ? "Create account" : "Sign in"}
        </PrimaryButton>

        <p className="pt-1 text-center text-sm text-slate-500">
          {mode === "signup" ? "Already have an account? " : "New to BizEazy Order? "}
          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === "signup" ? "signin" : "signup"));
              reset();
            }}
            className="-mx-1 -my-3 inline-block px-1 py-3 font-semibold text-brand-700 hover:text-brand-800"
          >
            {mode === "signup" ? "Sign in" : "Create an account"}
          </button>
        </p>
      </form>
    </div>
  );
}

/* ------------------------------- UI helpers ------------------------------- */

function Field({
  label,
  value,
  onChange,
  ...props
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </span>
      <input
        {...props}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-2xl border-2 border-slate-100 bg-slate-50 px-4 py-3 text-base text-slate-900 outline-none transition placeholder:text-slate-500 focus:border-accent-500 focus:bg-white disabled:text-slate-400"
      />
    </label>
  );
}

function PrimaryButton({
  children,
  loading,
}: {
  children: React.ReactNode;
  loading?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={loading}
      className="mt-1 flex w-full items-center justify-center rounded-full bg-brand-600 px-4 py-3.5 text-base font-bold text-on shadow-sm transition hover:brightness-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
    >
      {loading ? (
        <Spinner />
      ) : (
        <>
          {children}
          <span className="ml-3 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-brand-700" aria-hidden="true">
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </span>
        </>
      )}
    </button>
  );
}

function Banner({
  tone,
  children,
}: {
  tone: "error" | "info";
  children: React.ReactNode;
}) {
  const styles =
    tone === "error"
      ? "border-red-200 bg-red-50 text-red-700"
      : "border-brand-200 bg-brand-50 text-brand-700";
  return (
    <div className={`mb-4 rounded-xl border px-4 py-2.5 text-sm ${styles}`}>
      {children}
    </div>
  );
}

function Spinner() {
  return (
    <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-90"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
      />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}
