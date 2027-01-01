"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { TASK_STATUSES, TASK_STATUS_LABELS, type Priority, type TaskStatus } from "@/lib/tasks";
import { bulkUpdate, type BulkState } from "./actions";
import { DueDate, PriorityBadge, StageAge, StatusBadge, StepsProgress } from "./ui";
import { Avatar, Person } from "@/components/ui/avatar";

export type TableRow = {
  id: string;
  title: string;
  client: string;
  clientId: string | null;
  period: string;
  status: TaskStatus;
  priority: Priority;
  due: string | null;
  assignee: string;
  reviewer: string;
  ack: string;
  deleted: boolean;
  stepsTotal: number;
  stepsDone: number;
  stage: { days: number; stuck: boolean } | null;
};

export function TaskTable({
  rows,
  today,
  canAssign,
  canClose,
  canMap,
  users,
  reviewers,
  emptyText,
}: {
  rows: TableRow[];
  today: string;
  canAssign: boolean;
  canClose: boolean;
  /** May change the reviewer saved on clients' compliances. */
  canMap: boolean;
  users: { id: string; name: string }[];
  reviewers: { id: string; name: string }[];
  emptyText: string;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [op, setOp] = useState(canAssign ? "reassign" : "status");
  const [status, setStatus] = useState<string>("");
  const [state, action, pending] = useActionState<BulkState, FormData>(async (prev, fd) => {
    const r = await bulkUpdate(prev, fd);
    if (!r.error) setPicked(new Set());
    return r;
  }, {});

  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const bulkStatuses = TASK_STATUSES.filter((s) => canClose || !["filed", "not_applicable"].includes(s));

  return (
    <div className="flex flex-col gap-3">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && (
        <Alert tone={state.failures ? "info" : "success"}>
          {state.ok}
          {state.failures && (
            <>
              {" "}
              {state.failures.length} could not be changed:
              <ul className="mt-1 list-disc pl-5">
                {state.failures.slice(0, 20).map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </>
          )}
        </Alert>
      )}

      {picked.size > 0 && (
        <form action={action} className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm shadow-lg sm:static sm:shadow-sm">
          {[...picked].map((id) => (
            <input key={id} type="hidden" name="ids" value={id} />
          ))}
          <span className="font-medium">{picked.size} ticked:</span>
          <Select name="op" value={op} onChange={(e) => setOp(e.target.value)} className="w-auto">
            {canAssign && <option value="reassign">Reassign to</option>}
            {canAssign && <option value="reviewer">Change reviewer to</option>}
            <option value="status">Change status to</option>
            {canAssign && <option value="due">Change due date to</option>}
          </Select>
          {op === "reassign" && (
            <Select name="assigned_to" required className="w-auto" defaultValue="">
              <option value="" disabled>
                Choose a person
              </option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          )}
          {op === "reviewer" && (
            <>
              <Select key="reviewer" name="reviewer_id" required className="w-auto" defaultValue="">
                <option value="" disabled>
                  Choose a reviewer
                </option>
                {reviewers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
              {canMap && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="future" />
                  Also for these clients&apos; future tasks of the same compliance
                </label>
              )}
            </>
          )}
          {op === "status" && (
            <>
              <Select name="status" required className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="" disabled>
                  Choose a status
                </option>
                {bulkStatuses.map((s) => (
                  <option key={s} value={s}>
                    {TASK_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
              {status === "waiting_on_client" && (
                <label className="flex items-center gap-2">
                  Next follow-up
                  <Input type="date" name="next_follow_up_on" required min={today} className="w-auto" />
                </label>
              )}
              {status === "not_applicable" && (
                <Input name="status_reason" required placeholder="Reason" maxLength={500} className="w-60" />
              )}
            </>
          )}
          {op === "due" && <Input type="date" name="due_date" required className="w-auto" />}
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Applying…" : "Apply"}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
            Clear ticks
          </Button>
        </form>
      )}

      {/* Phones: one card per task */}
      <div className="flex flex-col gap-2 sm:hidden">
        {rows.length > 0 && (
          <label className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={allPicked}
              onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)))}
            />
            Tick all on this page
          </label>
        )}
        {rows.map((r) => (
          <div
            key={r.id}
            className={cn(
              "flex gap-3 rounded-2xl border border-slate-200/70 bg-card p-3.5 text-sm shadow-sm",
              picked.has(r.id) && "border-indigo-200 bg-indigo-50/60",
            )}
          >
            <input
              type="checkbox"
              aria-label={`Tick ${r.title}`}
              checked={picked.has(r.id)}
              onChange={() => toggle(r.id)}
              className="mt-1 h-4 w-4 shrink-0"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <Link href={`/tasks/${r.id}`} className="font-medium text-primary">
                  {r.title}
                </Link>
                <PriorityBadge priority={r.priority} />
              </div>
              {r.client && (
                <div className="truncate text-muted-foreground">
                  {r.clientId ? <Link href={`/clients/${r.clientId}`}>{r.client}</Link> : r.client}
                </div>
              )}
              {r.ack && <div className="font-mono text-xs text-muted-foreground">ARN {r.ack}</div>}
              <StepsProgress total={r.stepsTotal} done={r.stepsDone} />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <StatusBadge status={r.status} />
                <DueDate due={r.due} status={r.status} today={today} />
                <StageAge stage={r.stage} status={r.status} />
                <span className="ml-auto flex items-center gap-1.5 text-muted-foreground">
                  {r.assignee !== "Not assigned" && <Avatar name={r.assignee} size="xs" />}
                  {r.assignee}
                </span>
                {r.reviewer && <span className="w-full text-muted-foreground">Reviewer: {r.reviewer}</span>}
              </div>
            </div>
          </div>
        ))}
        {rows.length === 0 && (
          <p className="rounded-xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">{emptyText}</p>
        )}
      </div>

      <div className="hidden overflow-x-auto rounded-2xl border border-slate-200/70 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_30px_-18px_rgba(15,23,42,0.18)] sm:block">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b bg-muted/50 text-muted-foreground">
            <tr>
              <th className="w-10 px-3 py-2">
                <input
                  type="checkbox"
                  aria-label="Tick all on this page"
                  checked={allPicked}
                  onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)))}
                />
              </th>
              <th className="px-3 py-3 font-medium">Task</th>
              <th className="px-3 py-3 font-medium">Client</th>
              <th className="px-3 py-3 font-medium">Period</th>
              <th className="px-3 py-3 font-medium">Due date</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 font-medium">Assigned to</th>
              <th className="px-3 py-3 font-medium">Reviewer</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.id} className={cn("hover:bg-slate-50/80", picked.has(r.id) && "bg-indigo-50/70")}>
                <td className="px-3 py-2.5">
                  <input type="checkbox" aria-label={`Tick ${r.title}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} />
                </td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2">
                    <Link href={`/tasks/${r.id}`} className="whitespace-nowrap font-medium text-slate-900 hover:text-indigo-600">
                      {r.title}
                    </Link>
                    <PriorityBadge priority={r.priority} />
                  </span>
                  {r.ack && <div className="font-mono text-xs text-muted-foreground">ARN {r.ack}</div>}
                  <StepsProgress total={r.stepsTotal} done={r.stepsDone} className="mt-1" />
                </td>
                <td className="px-3 py-2.5">
                  {r.client && (
                    <span className="flex min-w-[10rem] max-w-[16rem] items-center gap-2">
                      <Avatar name={r.client} size="sm" square className="shrink-0 rounded-lg" />
                      {r.clientId ? (
                        <Link href={`/clients/${r.clientId}`} className="hover:underline">
                          {r.client}
                        </Link>
                      ) : (
                        r.client
                      )}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{r.period}</td>
                <td className="px-3 py-2.5">
                  <DueDate due={r.due} status={r.status} today={today} />
                </td>
                <td className="px-3 py-2.5">
                  <StatusBadge status={r.status} />
                  <div className="mt-0.5 pl-1">
                    <StageAge stage={r.stage} status={r.status} />
                  </div>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <Person name={r.assignee} muted={r.assignee === "Not assigned"} />
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <Person name={r.reviewer} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                  {emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
