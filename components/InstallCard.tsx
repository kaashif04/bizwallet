"use client";

import { useEffect, useState } from "react";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// After an order: offer to keep the wallet on the home screen. Android gets the install
// button; iPhone Safari has no such button, so it gets the two taps to do it. Once only.
export default function InstallCard() {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [ios, setIos] = useState(false);
  const [gone, setGone] = useState(true);
  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    if (standalone || localStorage.getItem("bw_install_seen")) return;
    setGone(false);
    const ua = navigator.userAgent;
    setIos(/iPhone|iPad/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|Instagram|FBAN|FBAV|Line\//.test(ua));
    const keep = (e: Event) => {
      e.preventDefault();
      setPrompt(e as Prompt);
    };
    window.addEventListener("beforeinstallprompt", keep);
    return () => window.removeEventListener("beforeinstallprompt", keep);
  }, []);
  const close = () => {
    localStorage.setItem("bw_install_seen", "1");
    setGone(true);
  };
  if (gone || (!prompt && !ios)) return null;
  return (
    <div className="mt-8 flex items-center gap-4 rounded-2xl bg-white p-5">
      <img src="/icon-192.png" alt="" className="h-12 w-12 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-ink-900">Keep BizEazy Wallet on your phone</p>
        <p className="mt-0.5 text-xs text-ink-600">
          {prompt ? "Opens like an app, with your points and orders." : "Tap Share, then “Add to Home Screen”."}
        </p>
      </div>
      {prompt ? (
        <button
          type="button"
          onClick={async () => {
            await prompt.prompt();
            await prompt.userChoice;
            close();
          }}
          className="shrink-0 rounded-full bg-brand-600 px-4 py-2.5 text-sm font-bold text-on shadow-sm transition active:scale-[0.98]"
        >
          Add
        </button>
      ) : (
        <button type="button" onClick={close} className="-mr-2 shrink-0 rounded-full px-3 py-2.5 text-sm font-bold text-ink-600 active:bg-ink-50">
          Got it
        </button>
      )}
    </div>
  );
}
