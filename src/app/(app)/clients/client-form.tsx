"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { CLIENT_TYPES, CLIENT_TYPE_LABELS, type ClientInput } from "@/lib/clients";
import { saveClient, type FormState } from "./actions";

type Props = {
  id?: string;
  initial: ClientInput;
  staff: { id: string; name: string }[];
  groups: string[];
  nextCode?: string;
};

const textareaClass =
  "flex min-h-[72px] w-full rounded-lg border border-input bg-background px-3 py-2 text-base sm:text-sm shadow-[0_1px_2px_rgba(16,24,40,0.04)] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15";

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

export function ClientForm({ id, initial, staff, groups, nextCode }: Props) {
  const [state, action, pending] = useActionState<FormState & { n?: number }, FormData>(
    async (prev, fd) => ({ ...(await saveClient(prev, fd)), n: (prev.n ?? 0) + 1 }),
    {},
  );
  const v = state.values ?? initial;
  const field = "mt-1.5 font-normal leading-normal";

  return (
    // The key re-creates the form after each try, so it shows what was typed.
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
      {state.warnings && (
        <Alert>
          <input type="hidden" name="warnings_seen" value="1" />
          <p className="font-medium">Please check before saving:</p>
          <ul className="mt-1 list-disc pl-5">
            {state.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <p className="mt-1">If it is correct, click “Save anyway”.</p>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Client name *">
          <Input name="name" defaultValue={v.name} required className={field} />
        </Field>
        <Field label="Client code" hint={id ? undefined : `Leave blank to get the next number${nextCode ? ` (${nextCode})` : ""}.`}>
          <Input name="client_code" defaultValue={v.client_code} className={field} />
        </Field>
        <Field label="Type" hint="Left blank, it is read from the PAN.">
          <Select name="type" defaultValue={v.type} className={field}>
            <option value="">—</option>
            {CLIENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {CLIENT_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="PAN">
          <Input name="pan" defaultValue={v.pan} maxLength={10} placeholder="ABCPS1234K" className={`${field} uppercase`} />
        </Field>
        <Field label="TAN">
          <Input name="tan" defaultValue={v.tan} maxLength={10} placeholder="AHMS12345B" className={`${field} uppercase`} />
        </Field>
        <Field label="CIN / LLPIN">
          <Input name="cin_llpin" defaultValue={v.cin_llpin} maxLength={21} className={`${field} uppercase`} />
        </Field>
        <div className="sm:col-span-2 lg:col-span-3">
          <Field label="GSTIN" hint="One per line if the client has more than one.">
            <textarea
              name="gstins"
              defaultValue={v.gstins}
              rows={2}
              placeholder="24ABCPS1234K1ZS"
              className={`${textareaClass} ${field} font-mono uppercase`}
            />
          </Field>
        </div>
        <Field label="Contact person">
          <Input name="contact_person" defaultValue={v.contact_person} className={field} />
        </Field>
        <Field label="Mobile">
          <Input name="mobile" defaultValue={v.mobile} inputMode="tel" placeholder="98xxxxxxxx" className={field} />
        </Field>
        <Field label="WhatsApp number" hint="Left blank, the mobile number is used.">
          <Input name="whatsapp_number" defaultValue={v.whatsapp_number} inputMode="tel" className={field} />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" defaultValue={v.email} className={field} />
        </Field>
        <Field label="Group">
          <Input name="group_name" defaultValue={v.group_name} list="client-groups" className={field} />
          <datalist id="client-groups">
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </Field>
        <Field label="Assigned staff">
          <Select name="staff" defaultValue={v.staff} className={field}>
            <option value="">Not assigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="sm:col-span-2 lg:col-span-3">
          <Field label="Remarks">
            <textarea name="remarks" defaultValue={v.remarks} rows={3} className={`${textareaClass} ${field}`} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={v.active !== "no"} className="size-4" />
          Active client
        </label>
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : state.warnings ? "Save anyway" : "Save client"}
        </Button>
        <Link href={id ? `/clients/${id}` : "/clients"} className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
