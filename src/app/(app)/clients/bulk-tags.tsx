"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { bulkTag, type TagBulkState } from "./actions";

/**
 * Wraps the client table. Ticking clients (checkboxes named "client") shows a
 * bar to add or remove one tag on all of them. A checkbox with data-all ticks
 * every client on the page.
 */
export function BulkTagForm({ firmTags, children }: { firmTags: string[]; children: React.ReactNode }) {
  const [state, action, pending] = useActionState<TagBulkState, FormData>(bulkTag, {});
  const [count, setCount] = useState(0);
  const ref = useRef<HTMLFormElement>(null);

  const boxes = () => Array.from(ref.current?.querySelectorAll<HTMLInputElement>('input[name="client"]') ?? []);
  const recount = () => setCount(boxes().filter((b) => b.checked).length);

  // Untick by setting each box (not form.reset(), which React does not
  // notice, so ticking the same box again would show no bar).
  const untickAll = () => {
    for (const b of boxes()) b.checked = false;
    const all = ref.current?.querySelector<HTMLInputElement>("input[data-all]");
    if (all) all.checked = false;
    setCount(0);
  };

  // After a successful change, untick everything and clear the tag.
  useEffect(() => {
    if (!state.done) return;
    for (const b of Array.from(ref.current?.querySelectorAll<HTMLInputElement>('input[name="client"], input[data-all]') ?? [])) b.checked = false;
    const tag = ref.current?.querySelector<HTMLSelectElement>('select[name="tag"]');
    if (tag) tag.value = "";
    setCount(0);
  }, [state]);

  // Sorting, filtering or turning the page can take ticked clients off the
  // page: count only the ticks that are still there.
  useEffect(() => {
    const all = boxes();
    setCount(all.filter((b) => b.checked).length);
    const head = ref.current?.querySelector<HTMLInputElement>("input[data-all]");
    if (head) head.checked = all.length > 0 && all.every((b) => b.checked);
  }, [children]);

  return (
    <form
      ref={ref}
      // Sent by hand so the ticks stay if something goes wrong (a form action
      // would clear them every time).
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => action(fd));
      }}
      onChange={(e) => {
        const t = e.target as unknown as HTMLInputElement;
        if (t.dataset.all !== undefined) for (const b of boxes()) b.checked = t.checked;
        else if (t.name === "client") {
          const all = ref.current?.querySelector<HTMLInputElement>("input[data-all]");
          if (all) all.checked = boxes().every((b) => b.checked);
        }
        recount();
      }}
      className="flex flex-col gap-3"
    >
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.done && <Alert tone="success">{state.done}</Alert>}
      {children}
      {count > 0 && (
        <div className="sticky bottom-20 z-10 lg:bottom-5 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-white/95 p-3 shadow-lg backdrop-blur">
          <span className="text-sm font-medium text-slate-800">
            {count} client{count === 1 ? "" : "s"} ticked
          </span>
          <Select name="tag" aria-label="Tag to add or remove" className="w-56" defaultValue="">
            <option value="" disabled>
              Choose a tag
            </option>
            {firmTags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <Link href="/settings/tags" className="text-xs text-muted-foreground underline">
            Manage tags
          </Link>
          <Button type="submit" name="mode" value="add" disabled={pending}>
            {pending ? "Saving…" : "Add tag"}
          </Button>
          <Button type="submit" name="mode" value="remove" variant="outline" disabled={pending}>
            Remove tag
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={untickAll}
          >
            Untick all
          </Button>
        </div>
      )}
    </form>
  );
}
