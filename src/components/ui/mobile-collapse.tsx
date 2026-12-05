"use client";

import { useState } from "react";

/**
 * On phones, hides a block (e.g. a long filter form) behind a "Filters" button
 * so the list is visible first. On larger screens it is always shown.
 */
export function MobileCollapse({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3 text-sm font-medium shadow-sm sm:hidden"
      >
        <span className="flex items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
            <path d="M3 5h18M6 12h12M10 19h4" />
          </svg>
          {label}
          {hint && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">{hint}</span>}
        </span>
        <span aria-hidden className={"transition-transform " + (open ? "rotate-180" : "")}>
          ▾
        </span>
      </button>
      <div className={(open ? "mt-3 block" : "hidden") + " sm:mt-0 sm:block"}>{children}</div>
    </div>
  );
}
