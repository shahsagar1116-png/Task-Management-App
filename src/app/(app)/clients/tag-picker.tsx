"use client";

import Link from "next/link";
import { useState } from "react";
import { TAG_MAX_COUNT } from "@/lib/clients";
import { cn } from "@/lib/utils";

/**
 * Tick tags from the firm's list (Settings > Client tags). Sent as one hidden
 * field, one tag per line.
 */
export function TagPicker({ name, initial, options }: { name: string; initial: string[]; options: string[] }) {
  const [picked, setPicked] = useState<string[]>(initial);
  // A tag on the client that is no longer in the list still shows, so it can be taken off.
  const all = [...options, ...initial.filter((t) => !options.includes(t))];
  const toggle = (t: string) =>
    setPicked((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : cur.length >= TAG_MAX_COUNT ? cur : [...cur, t]));

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name={name} value={picked.join("\n")} />
      {all.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No tags yet.{" "}
          <Link href="/settings/tags" className="font-medium text-primary underline">
            Add tags in Settings › Client tags
          </Link>
          .
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {all.map((t) => {
            const on = picked.includes(t);
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(t)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors",
                  on
                    ? "border-indigo-500 bg-indigo-600 text-white shadow-sm"
                    : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50",
                )}
              >
                <span aria-hidden>{on ? "✓" : "+"}</span>
                {t}
              </button>
            );
          })}
        </div>
      )}
      {all.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Click to tick or untick. To add a new tag, go to{" "}
          <Link href="/settings/tags" className="underline">
            Settings › Client tags
          </Link>
          .
        </p>
      )}
    </div>
  );
}
