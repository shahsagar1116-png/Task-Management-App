"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { HOLIDAY_NAME_MAX, weekdayName, type Holiday } from "@/lib/holidays";
import { addHoliday, editHoliday, removeHoliday, type HolidayState } from "./actions";

export function AddHolidayForm() {
  const [state, action, pending] = useActionState<HolidayState, FormData>(addHoliday, {});
  const [v, setV] = useState({ name: "", from: "", to: "" });
  // Empty the form after a save; keep what was typed after an error.
  const [cleared, setCleared] = useState<number | undefined>();
  if (state.ok && cleared !== state.n) {
    setCleared(state.n);
    setV({ name: "", from: "", to: "" });
  }
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((old) => ({ ...old, [k]: e.target.value }));

  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_10rem_auto] sm:items-end">
        <Label className="flex flex-col gap-1.5">
          Holiday
          <Input name="name" required maxLength={HOLIDAY_NAME_MAX} placeholder="e.g. Diwali" value={v.name} onChange={set("name")} />
        </Label>
        <Label className="flex flex-col gap-1.5">
          Date
          <Input type="date" name="from" required value={v.from} onChange={set("from")} />
        </Label>
        <Label className="flex flex-col gap-1.5">
          Last date (optional)
          <Input type="date" name="to" min={v.from || undefined} value={v.to} onChange={set("to")} />
        </Label>
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add"}
        </Button>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.ok}</Alert>}
    </form>
  );
}

/** One holiday: date, weekday and name, with Edit and Remove. */
export function HolidayRow({ id, day, name }: Holiday) {
  const [editing, setEditing] = useState(false);
  const [editState, edit, saving] = useActionState<HolidayState, FormData>(async (prev, fd) => {
    const r = await editHoliday(prev, fd);
    if (r.ok) setEditing(false);
    return r;
  }, {});
  const [removeState, remove, removing] = useActionState<HolidayState, FormData>(removeHoliday, {});
  const error = editState.error ?? removeState.error;

  return (
    <li className="flex flex-col gap-2 px-6 py-2">
      {editing ? (
        <form action={edit} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={id} />
          <Input type="date" name="day" required defaultValue={day} className="w-40" aria-label="Date" />
          <Input name="name" required defaultValue={name} maxLength={HOLIDAY_NAME_MAX} className="w-64" aria-label="Holiday" />
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="w-44 text-sm tabular-nums text-slate-600">
            {formatDate(day)} <span className="text-muted-foreground">{weekdayName(day)}</span>
          </span>
          <span className="text-sm font-medium text-slate-900">{name}</span>
          <span className="ml-auto flex gap-1">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)}>
              Edit
            </Button>
            <form
              action={remove}
              onSubmit={(e) => {
                if (!window.confirm(`Remove ${name} (${formatDate(day)}) from the holidays?`)) e.preventDefault();
              }}
            >
              <input type="hidden" name="id" value={id} />
              <Button type="submit" size="sm" variant="ghost" className="text-destructive" disabled={removing}>
                {removing ? "Removing…" : "Remove"}
              </Button>
            </form>
          </span>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </li>
  );
}
