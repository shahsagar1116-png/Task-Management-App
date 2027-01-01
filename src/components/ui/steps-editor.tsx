"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_STEPS, STEP_MAX_LENGTH, type StepInput } from "@/lib/steps";

const icon =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent";

/**
 * A list of steps to add, rename, reorder and remove. The list goes to the
 * server as JSON in one hidden field (parseSteps in src/lib/steps.ts).
 */
export function StepsEditor({
  name,
  initial,
  addLabel = "Add step",
  placeholder,
  max = MAX_STEPS,
  reorder = true,
}: {
  name: string;
  initial: StepInput[];
  addLabel?: string;
  placeholder?: string;
  max?: number;
  /** Show the move up / down buttons. */
  reorder?: boolean;
}) {
  const [rows, setRows] = useState(() => initial.map((s, i) => ({ ...s, key: i })));
  const [nextKey, setNextKey] = useState(initial.length);
  const [focus, setFocus] = useState<number | null>(null); // the row just added

  const add = (at: number) => {
    if (rows.length >= max) return;
    setRows([...rows.slice(0, at), { name: "", key: nextKey }, ...rows.slice(at)]);
    setFocus(nextKey);
    setNextKey(nextKey + 1);
  };
  const move = (i: number, by: number) => {
    const next = [...rows];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    setRows(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name={name} value={JSON.stringify(rows.map(({ id, name: n }) => ({ id, name: n })))} />
      {rows.map((r, i) => (
        <div key={r.key} className="flex max-w-xl items-center gap-1">
          <span className="w-6 shrink-0 text-right text-xs text-muted-foreground">{i + 1}.</span>
          <Input
            value={r.name}
            aria-label={`Step ${i + 1}`}
            autoFocus={focus === r.key}
            maxLength={STEP_MAX_LENGTH}
            placeholder={placeholder}
            onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)))}
            onKeyDown={(e) => {
              // Enter starts the next step instead of saving the whole form.
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (r.name.trim()) add(i + 1);
            }}
            className="ml-1 min-w-0 flex-1"
          />
          {reorder && (
            <>
              <button type="button" className={icon} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move step ${i + 1} up`} title="Move up">
                ↑
              </button>
              <button type="button" className={icon} disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={`Move step ${i + 1} down`} title="Move down">
                ↓
              </button>
            </>
          )}
          <button type="button" className={icon} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} aria-label={`Remove step ${i + 1}`} title="Remove">
            ×
          </button>
        </div>
      ))}
      <div>
        <Button type="button" variant="outline" size="sm" disabled={rows.length >= max} onClick={() => add(rows.length)}>
          {addLabel}
        </Button>
      </div>
    </div>
  );
}
