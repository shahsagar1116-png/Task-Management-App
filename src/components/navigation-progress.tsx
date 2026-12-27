"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Thin bar across the top of the screen that starts the moment someone clicks a
 * link or applies filters, and finishes when the new page shows. Without it a
 * click on a slow moment (for example the first click after the app has been
 * idle) showed nothing at all, so it looked like the click had not worked.
 */
export function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}

function sameUrl(a: URL, b: URL) {
  return a.pathname === b.pathname && a.search === b.search;
}

function Bar() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [width, setWidth] = useState(0); // 0 = hidden
  const timers = useRef<number[]>([]);

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  // The new page is on screen: run the bar to the end and hide it.
  useEffect(() => {
    clear();
    setWidth((w) => (w > 0 ? 100 : 0));
    timers.current.push(window.setTimeout(() => setWidth(0), 250));
    return clear;
  }, [pathname, search]);

  useEffect(() => {
    const start = () => {
      clear();
      setWidth(15);
      // Creep forward so it keeps looking alive, but never reach the end on its own.
      [[150, 35], [600, 55], [1500, 70], [3000, 82], [6000, 90]].forEach(([ms, w]) =>
        timers.current.push(window.setTimeout(() => setWidth(w!), ms)),
      );
      // Safety net: hide it if the page never changes (e.g. a download link).
      timers.current.push(window.setTimeout(() => setWidth(0), 20000));
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || a.target === "_blank" || a.hasAttribute("download")) return;
      const to = new URL(a.href, location.href);
      if (to.origin !== location.origin || sameUrl(to, new URL(location.href))) return;
      // Files (Excel exports, templates) download without changing the page.
      if (/\/(export|template)$/.test(to.pathname) || to.pathname.startsWith("/api/") || to.pathname.startsWith("/auth/")) return;
      start();
    };

    // Filter forms (GET) change the address; server-action forms show their own "Saving…".
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement | null;
      // Save buttons are forms too, but have no address of their own (React gives
      // them "javascript:…"); the page stays, so the bar would run on for 20 s.
      if (!form || form.method !== "get" || !form.getAttribute("action")?.startsWith("/")) return;
      start();
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, []);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]"
      style={{ opacity: width > 0 ? 1 : 0, transition: "opacity 200ms" }}
    >
      <div
        className="h-full bg-gradient-to-r from-indigo-500 to-violet-500 shadow-[0_0_8px_rgba(99,102,241,0.6)]"
        style={{ width: `${width}%`, transition: width === 0 ? "none" : "width 300ms ease-out" }}
      />
    </div>
  );
}
