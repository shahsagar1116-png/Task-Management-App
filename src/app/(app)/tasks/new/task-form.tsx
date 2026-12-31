"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { PRIORITIES, PRIORITY_LABELS } from "@/lib/tasks";
import { createTask, type CreateState } from "../actions";
import { textareaClass } from "../ui";

const field = "mt-1.5 font-normal leading-normal";

export function TaskForm({
  canAssign,
  clients,
  types,
  assignees,
  reviewers,
  initialClient,
}: {
  canAssign: boolean;
  clients: { id: string; label: string; staff: string | null; reviewer: string | null; reviewers: Record<string, string>; gstins: { gstin: string; name: string }[] }[];
  types: { id: string; name: string; gst: boolean; frequency: string; periods: string[]; defaultPeriod: string }[];
  assignees: { id: string; name: string }[];
  reviewers: { id: string; name: string }[];
  initialClient: string;
}) {
  const [state, action, pending] = useActionState<CreateState & { n?: number }, FormData>(
    async (prev, fd) => ({ ...(await createTask(prev, fd)), n: (prev.n ?? 0) + 1 }),
    {},
  );
  const v = state.values ?? {};
  const [client, setClient] = useState(v.client_id ?? initialClient);
  const [type, setType] = useState(v.compliance_type_id ?? "");
  const [assignee, setAssignee] = useState(v.assigned_to ?? clients.find((c) => c.id === initialClient)?.staff ?? "");
  // The reviewer set for this compliance, else the client's, when that person can still review.
  const reviewerOf = (id: string, typeId: string) => {
    const c = clients.find((x) => x.id === id);
    return [c?.reviewers[typeId], c?.reviewer].find((r) => r && reviewers.some((u) => u.id === r)) ?? "";
  };
  const [reviewer, setReviewer] = useState(v.reviewer_id ?? reviewerOf(initialClient, ""));
  const t = types.find((x) => x.id === type);
  const needsPeriod = t && t.frequency !== "one-time";
  // GST return of a client with more than one GSTIN: ask which one.
  const clientGstins = clients.find((c) => c.id === client)?.gstins ?? [];
  const askGstin = !!t?.gst && clientGstins.length > 1;

  return (
    <Card>
      <CardContent className="pt-6">
        <form key={state.n ?? 0} action={action} className="flex flex-col gap-4">
          {state.errors && (
            <Alert tone="error">
              <ul className="list-disc pl-5">
                {state.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Label className="flex flex-col sm:col-span-2">
              Client *
              <Select
                name="client_id"
                required
                value={client}
                onChange={(e) => {
                  setClient(e.target.value);
                  const staff = clients.find((c) => c.id === e.target.value)?.staff;
                  if (staff && canAssign) setAssignee(staff);
                  setReviewer(reviewerOf(e.target.value, type));
                }}
                className={field}
              >
                <option value="">Choose a client</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Label>
            <Label className="flex flex-col">
              Compliance (optional)
              <Select
                name="compliance_type_id"
                value={type}
                onChange={(e) => {
                  setType(e.target.value);
                  // Only when the two compliances have different reviewers, so a hand-picked one stays.
                  const next = reviewerOf(client, e.target.value);
                  if (next !== reviewerOf(client, type)) setReviewer(next);
                }}
                className={field}
              >
                <option value="">None: other work (notice, certificate …)</option>
                {types.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            </Label>
            {needsPeriod ? (
              <Label className="flex flex-col">
                Period *
                <Select
                  key={t.id}
                  name="period_label"
                  required
                  defaultValue={v.compliance_type_id === t.id && v.period_label ? v.period_label : t.defaultPeriod}
                  className={field}
                >
                  {t.periods.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </Label>
            ) : (
              <div />
            )}
            {askGstin && (
              <Label className="flex flex-col sm:col-span-2">
                GSTIN *
                <Select key={client} name="gstin" required defaultValue={v.client_id === client ? (v.gstin ?? "") : ""} className={field}>
                  <option value="">Choose the GSTIN</option>
                  {clientGstins.map((g) => (
                    <option key={g.gstin} value={g.gstin}>
                      {g.name === g.gstin ? g.gstin : `${g.name} (${g.gstin})`}
                    </option>
                  ))}
                </Select>
              </Label>
            )}
            <Label className="flex flex-col sm:col-span-2">
              Title {type ? "(leave blank to use the compliance and period)" : "*"}
              <Input name="title" required={!type} defaultValue={v.title} maxLength={200} className={field} />
            </Label>
            {canAssign && (
              <Label className="flex flex-col">
                Assigned to
                <Select name="assigned_to" value={assignee} onChange={(e) => setAssignee(e.target.value)} className={field}>
                  <option value="">Not assigned</option>
                  {assignees.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
              </Label>
            )}
            <Label className="flex flex-col">
              Reviewer
              <Select name="reviewer_id" value={reviewer} onChange={(e) => setReviewer(e.target.value)} className={field}>
                <option value="">None</option>
                {reviewers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Label>
            <Label className="flex flex-col">
              Due date
              <Input type="date" name="due_date" defaultValue={v.due_date} className={field} />
              {type && <span className="mt-1 text-xs font-normal text-muted-foreground">Leave blank to take it from the due-date calendar.</span>}
            </Label>
            <Label className="flex flex-col">
              Priority
              <Select name="priority" defaultValue={v.priority || "normal"} className={field}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </Select>
            </Label>
            <Label className="flex flex-col sm:col-span-2">
              Remarks
              <textarea name="remarks" defaultValue={v.remarks} maxLength={2000} className={`${textareaClass} ${field}`} />
            </Label>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create task"}
            </Button>
            <Link href="/tasks" className={buttonVariants({ variant: "ghost" })}>
              Cancel
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
