import { Spinner } from "@/components/ui/submit-button";

// Shown the instant someone clicks a menu item or link, while the page's data
// loads. Without it the old page just sat there until the new one was ready.
export default function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-live="polite">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner /> Loading…
      </div>
      <div className="h-8 w-64 animate-pulse rounded bg-muted" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-lg border bg-muted/60" />
        ))}
      </div>
      <div className="flex flex-col gap-2 rounded-lg border bg-card p-4">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-5 animate-pulse rounded bg-muted" style={{ width: `${90 - i * 7}%` }} />
        ))}
      </div>
    </div>
  );
}
