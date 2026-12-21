"use client";

import { useState } from "react";

/**
 * A one-line search bar with a "Filters" button that opens the rest of the
 * filters below it. The filters start closed so more of the list fits on
 * screen; the closed fields stay inside the form, so searching keeps them.
 */
export function FilterBar({
  bar,
  end,
  panel,
  activeCount,
}: {
  bar: React.ReactNode; // search box and Search button
  end?: React.ReactNode; // Clear link and "Showing 1–27 of 27"
  panel: React.ReactNode; // the other filters
  activeCount: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {bar}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className={
            "inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium shadow-sm transition sm:h-9 " +
            (open || activeCount
              ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              : "border-input bg-background text-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary")
          }
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
            <path d="M3 5h18M6 12h12M10 19h4" />
          </svg>
          Filters
          {activeCount > 0 && (
            <span className="rounded-full bg-indigo-600 px-1.5 text-xs font-semibold leading-5 text-white">{activeCount}</span>
          )}
          <span aria-hidden className={"text-xs transition-transform " + (open ? "rotate-180" : "")}>
            ▾
          </span>
        </button>
        {end}
      </div>
      <div className={open ? "mt-3 border-t pt-3" : "hidden"}>{panel}</div>
    </>
  );
}
