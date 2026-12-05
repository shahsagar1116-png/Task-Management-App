"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { saveDueDate, type DueDateFormState } from "../actions";

type Values = { due_date: string; extended_due_date: string; notes: string };

export function DueDateForm({ id, initial }: { id: string; initial: Values }) {
  const [state, action, pending] = useActionState<DueDateFormState & { n?: number }, FormData>(
    async (prev, fd) => ({ ...(await saveDueDate(prev, fd)), n: (prev.n ?? 0) + 1 }),
    {},
  );
  const v = state.values ?? initial;
  const field = "mt-1.5 font-normal leading-normal";
  return (
    <form key={state.n ?? 0} action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={id} />
      {state.errors && <Alert tone="error">{state.errors.join(" ")}</Alert>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Label className="flex flex-col">
          Due date *
          <Input type="date" name="due_date" defaultValue={v.due_date} required className={field} />
        </Label>
        <Label className="flex flex-col">
          Extended due date
          <Input type="date" name="extended_due_date" defaultValue={v.extended_due_date} className={field} />
        </Label>
        <Label className="flex flex-col">
          Note
          <Input
            name="notes"
            defaultValue={v.notes}
            maxLength={500}
            placeholder="e.g. CBIC Notification 12/2026"
            className={field}
          />
        </Label>
      </div>
      <p className="text-xs text-muted-foreground">Clear the extended due date to remove an extension.</p>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Link href="/due-dates" className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
