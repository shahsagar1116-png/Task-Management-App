"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { CLIENT_TYPES, CLIENT_TYPE_LABELS, type ClientInput } from "@/lib/clients";
import { GST_SCHEMES, GST_SCHEME_LABELS, GSTIN_LABEL_MAX, cleanGstinInfo, gstState, type GstScheme } from "@/lib/gst";
import { saveClient, type FormState } from "./actions";
import { TagPicker } from "./tag-picker";

type Props = {
  id?: string;
  initial: ClientInput;
  staff: { id: string; name: string }[];
  /** Partners and managers. */
  reviewers: { id: string; name: string }[];
  /** The firm's tag list (Settings > Client tags). */
  firmTags: string[];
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

export function ClientForm({ id, initial, staff, reviewers, firmTags, nextCode }: Props) {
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
          <GstinFields gstins={v.gstins ?? ""} info={v.gstin_info ?? ""} />
        </div>
        <Field label="Contact person">
          <Input name="contact_person" defaultValue={v.contact_person} className={field} />
        </Field>
        <Field label="Mobile" hint="Outside India, start with the country code, e.g. +1 212 555 0123 (US).">
          <Input name="mobile" defaultValue={v.mobile} inputMode="tel" placeholder="98xxxxxxxx" className={field} />
        </Field>
        <Field label="WhatsApp number" hint="Left blank, the mobile number is used.">
          <Input name="whatsapp_number" defaultValue={v.whatsapp_number} inputMode="tel" className={field} />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" defaultValue={v.email} className={field} />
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
        <Field label="Reviewer" hint="New tasks of this client start with this reviewer.">
          <Select name="reviewer" defaultValue={v.reviewer} className={field}>
            <option value="">Not set</option>
            {reviewers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-3">
          <div className="text-sm font-medium text-slate-700">Tags</div>
          <TagPicker
            name="tags"
            initial={(v.tags ?? "").split("\n").map((t) => t.trim()).filter(Boolean)}
            options={firmTags}
          />
        </div>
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

type GstinRow = { key: number; gstin: string; label: string; scheme: GstScheme | "" };

/**
 * One line per GSTIN: the number, a short name (shown in task titles when the
 * client has more than one) and Monthly / QRMP / Composition (decides which GST returns are
 * ticked for it by default). Sent as two hidden fields: gstins and gstin_info.
 */
function GstinFields({ gstins, info }: { gstins: string; info: string }) {
  const [rows, setRows] = useState<GstinRow[]>(() => {
    const list = gstins
      .split(/[,;/\n]+/)
      .map((g) => g.replace(/\s+/g, "").toUpperCase())
      .filter(Boolean);
    const details = cleanGstinInfo(info, list);
    const out = list.map((g, i) => ({ key: i, gstin: g, label: details[g]?.label ?? "", scheme: details[g]?.scheme ?? ("" as const) }));
    return out.length ? out : [{ key: 0, gstin: "", label: "", scheme: "" }];
  });
  const update = (key: number, patch: Partial<GstinRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const filled = rows.map((r) => ({ ...r, gstin: r.gstin.replace(/\s+/g, "").toUpperCase() })).filter((r) => r.gstin);
  const infoJson = JSON.stringify(
    Object.fromEntries(filled.map((r) => [r.gstin, { label: r.label.trim() || undefined, scheme: r.scheme || undefined }])),
  );
  const small = "h-9 font-normal";

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name="gstins" value={filled.map((r) => r.gstin).join("\n")} />
      <input type="hidden" name="gstin_info" value={infoJson} />
      <div className="text-sm font-medium">GSTIN</div>
      <div className="hidden gap-2 text-xs text-muted-foreground lg:grid lg:grid-cols-[minmax(10rem,15rem)_minmax(8rem,1fr)_minmax(9rem,11rem)_auto]">
        <span>GSTIN</span>
        <span>Short name (optional), e.g. Mumbai branch</span>
        <span>Files GST returns</span>
        <span />
      </div>
      {rows.map((r) => {
        const state = r.gstin.length >= 2 ? gstState(r.gstin.toUpperCase()) : null;
        return (
          <div key={r.key} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-2 lg:items-start lg:border-0 lg:p-0 lg:grid-cols-[minmax(10rem,15rem)_minmax(8rem,1fr)_minmax(9rem,11rem)_auto]">
            <div>
              <Input
                value={r.gstin}
                onChange={(e) => update(r.key, { gstin: e.target.value })}
                maxLength={15}
                placeholder="24ABCPS1234K1ZS"
                aria-label="GSTIN"
                className={`${small} font-mono uppercase`}
              />
              {state && <p className="mt-0.5 text-xs text-muted-foreground">{state}</p>}
            </div>
            <Input
              value={r.label}
              onChange={(e) => update(r.key, { label: e.target.value })}
              maxLength={GSTIN_LABEL_MAX}
              placeholder="Short name (optional)"
              aria-label="Short name for this GSTIN"
              className={small}
            />
            <Select
              value={r.scheme}
              onChange={(e) => update(r.key, { scheme: e.target.value as GstScheme | "" })}
              aria-label="Monthly, QRMP or Composition"
              className={small}
            >
              <option value="">Not set</option>
              {GST_SCHEMES.map((s) => (
                <option key={s} value={s}>
                  {GST_SCHEME_LABELS[s]}
                </option>
              ))}
            </Select>
            <Button
              type="button"
              variant="ghost"
              className="h-9 justify-self-start px-2 text-xs"
              onClick={() =>
                setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [{ key: r.key + 1, gstin: "", label: "", scheme: "" }]))
              }
            >
              Remove
            </Button>
          </div>
        );
      })}
      <div>
        <Button
          type="button"
          variant="outline"
          className="h-8 text-xs"
          onClick={() => setRows((rs) => [...rs, { key: Math.max(0, ...rs.map((x) => x.key)) + 1, gstin: "", label: "", scheme: "" }])}
        >
          + Add GSTIN
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        A client with more than one GSTIN gets a separate GST task for each one. Monthly, QRMP or Composition decides
        which GST returns each GSTIN gets by default: a composition GSTIN gets CMP-08 and GSTR-4, not GSTR-1, GSTR-3B or
        GSTR-9. If you change this for a client whose GST returns are already ticked, update them on its Compliances tab too.
      </p>
    </div>
  );
}
