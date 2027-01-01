"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { CATEGORIES, FREQUENCIES, FREQUENCY_LABELS, MONTHS, type TypeInput } from "@/lib/compliance";
import { StepsEditor } from "@/components/ui/steps-editor";
import { parseSteps } from "@/lib/steps";
import { saveComplianceType, type TypeFormState } from "./actions";

const textareaClass =
  "flex min-h-[120px] w-full rounded-lg border border-input bg-background px-3 py-2 text-base sm:text-sm shadow-[0_1px_2px_rgba(16,24,40,0.04)] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15";
const field = "mt-1.5 font-normal leading-normal";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="flex flex-col">
        {label}
        {children}
      </Label>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function TypeForm({ id, initial }: { id?: string; initial: TypeInput }) {
  const [state, action, pending] = useActionState<TypeFormState & { n?: number }, FormData>(
    async (prev, fd) => ({ ...(await saveComplianceType(prev, fd)), n: (prev.n ?? 0) + 1 }),
    {},
  );
  const v = state.values ?? initial;
  const [frequency, setFrequency] = useState(v.frequency ?? "monthly");

  return (
    <form key={state.n ?? 0} action={action} className="flex flex-col gap-5">
      {id && <input type="hidden" name="id" value={id} />}
      {state.errors && (
        <Alert tone="error">
          <p className="font-medium">Please fix the following:</p>
          <ul className="mt-1 list-disc pl-5">
            {state.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Code *" hint="Short, no spaces, e.g. GSTR3B">
          <Input name="code" defaultValue={v.code} required className={field} />
        </Field>
        <Field label="Name *">
          <Input name="name" defaultValue={v.name} required className={field} />
        </Field>
        <Field label="Category *">
          <Select name="category" defaultValue={v.category || "GST"} className={field}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Frequency *">
          <Select name="frequency" value={frequency} onChange={(e) => setFrequency(e.target.value)} className={field}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABELS[f]}
              </option>
            ))}
          </Select>
        </Field>
        {frequency === "annual" && (
          <Field label="Period name" hint="How the year is shown on tasks">
            <Select name="annual_label" defaultValue={v.annual_label || "FY"} className={field}>
              <option value="FY">Financial year (FY 2026-27)</option>
              <option value="AY">Assessment year (AY 2027-28)</option>
            </Select>
          </Field>
        )}
      </div>

      {frequency !== "one-time" && (
        <fieldset className="flex flex-col gap-3 rounded-lg border p-4">
          <legend className="px-1 text-sm font-medium">Default due date</legend>
          <p className="text-sm text-muted-foreground">
            Counted from the month the period ends. Examples: GSTR-3B for November is due on day <b>20</b>,{" "}
            <b>1</b> month after (20 December). The income tax return for FY 2026-27 is due on day <b>31</b>,{" "}
            <b>4</b> months after March (31 July). Day 31 means the last day of the month. Leave the day blank
            to enter every date by hand.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Due on day">
              <Input name="rule_day" type="number" min={1} max={31} defaultValue={v.rule_day} className={field} />
            </Field>
            <Field label="Months after the period ends">
              <Input name="rule_months" type="number" min={0} max={24} defaultValue={v.rule_months || "1"} className={field} />
            </Field>
          </div>
          <p className="text-sm text-muted-foreground">
            Optional: a different date for the period ending in one month (e.g. TDS payment for March is due 30 April,
            not 7 April: month March, day 30, 1 month after).
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Period ending in">
              <Select name="exc_month" defaultValue={v.exc_month} className={field}>
                <option value="">— none —</option>
                {MONTHS.map((m, i) => (
                  <option key={m} value={String(i + 1)}>
                    {m}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Due on day">
              <Input name="exc_day" type="number" min={1} max={31} defaultValue={v.exc_day} className={field} />
            </Field>
            <Field label="Months after">
              <Input name="exc_months" type="number" min={0} max={24} defaultValue={v.exc_months} className={field} />
            </Field>
          </div>
          {frequency === "monthly" && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="skip_quarter_end" defaultChecked={v.skip_quarter_end === "on"} />
              Skip March, June, September and December (e.g. PMT-06 is paid only for the first two months of a quarter)
            </label>
          )}
          {id && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="recalc" />
              Also change upcoming dates already in the calendar to this rule (extended dates are kept)
            </label>
          )}
        </fieldset>
      )}

      <fieldset className="flex flex-col gap-3 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Work steps (optional)</legend>
        <p className="text-sm text-muted-foreground">
          What your team does inside each task, in order. Example for monthly accounting: bills booking, bank reco, journals.
          Every new task of this type starts with these steps, and it can be sent for review only when each one is ticked or
          marked “Not needed”. To change the steps for one client, use that client&apos;s Compliances tab.
        </p>
        <StepsEditor name="steps" initial={parseSteps(v.steps).steps} />
        {id && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="steps_tasks" defaultChecked />
            Also change the steps on open tasks already created (ticked steps are kept)
          </label>
        )}
      </fieldset>

      <Field
        label="Document checklist"
        hint="Papers the client must send, one per line. Pending ones go into the message asking the client for documents."
      >
        <textarea name="checklist" defaultValue={v.checklist} className={`${textareaClass} ${field}`} />
      </Field>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="requires_ack" defaultChecked={v.requires_ack === "on"} />
        This is a return: an ARN (acknowledgement number) is required to mark a task filed
      </label>

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Link href="/compliances" className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
