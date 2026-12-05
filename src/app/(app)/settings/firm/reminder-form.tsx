"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { saveReminderSettings, type ReminderState } from "./actions";

export function ReminderForm({
  initial,
  templates,
}: {
  initial: { enabled: boolean; days: number; templateId: string };
  templates: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<ReminderState, FormData>(saveReminderSettings, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.message && <Alert tone="success">{state.message}</Alert>}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="enabled" defaultChecked={initial.enabled} /> Send automatic email reminders
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="days">Every how many days</Label>
          <Input id="days" name="days" type="number" min={1} max={30} defaultValue={initial.days} required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="template_id">Message template</Label>
          <Select id="template_id" name="template_id" defaultValue={initial.templateId}>
            <option value="">Choose …</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
