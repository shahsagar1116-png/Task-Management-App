"use client";

import { TableScroll } from "@/components/ui/table-scroll";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { TASK_STATUSES, TASK_STATUS_LABELS, dayCount, isClosed, type Priority, type TaskStatus } from "@/lib/tasks";
import { bulkUpdate, type BulkState } from "./actions";
import { DueDate, PriorityBadge, StageAge, StatusBadge, StepsProgress } from "./ui";
import { Avatar, Person } from "@/components/ui/avatar";
import { Tags } from "@/components/ui/tag";
import { formatDate } from "@/lib/format";
import { TASK_COLUMN_SET, type ColumnSetting, type TaskColumn } from "@/lib/task-columns";
import { ColumnHeader, ColumnPicker, useColumns } from "@/components/ui/columns";

export type TableRow = {
  id: string;
  title: string;
  client: string;
  clientId: string | null;
  code: string;
  tags: string[];
  compliance: string;
  gstin: string;
  /** Documents received; null when they were not read (column hidden). */
  docs: { total: number; received: number } | null;
  followUp: string | null;
  completed: string | null;
  remarks: string;
  source: "recurring" | "manual";
  created: string;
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

const dash = <span className="text-muted-foreground">—</span>;

/** What a task shows in one column of the table. */
function Cell({ column, r, today }: { column: TaskColumn; r: TableRow; today: string }) {
  switch (column) {
    case "task":
      return (
        <Link href={`/tasks/${r.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
          {r.title}
        </Link>
      );
    case "code":
      return r.code || dash;
    case "client":
      if (!r.client) return dash;
      return (
        <span className="flex items-center gap-2">
          <Avatar name={r.client} size="sm" square className="rounded-lg" />
          {r.clientId ? (
            <Link href={`/clients/${r.clientId}`} className="min-w-0 hover:underline">
              {r.client}
            </Link>
          ) : (
            r.client
          )}
        </span>
      );
    case "period":
      return r.period || dash;
    case "due":
      return <DueDate due={r.due} status={r.status} today={today} />;
    case "status":
      return <StatusBadge status={r.status} />;
    case "assignee":
      return <Person name={r.assignee} muted={r.assignee === "Not assigned"} />;
    case "reviewer":
      return <Person name={r.reviewer} />;
    case "stage":
      if (!r.stage || isClosed(r.status)) return dash;
      return (
        <span className={r.stage.stuck ? "font-medium text-rose-600" : undefined} title={r.stage.stuck ? "No movement for a while" : undefined}>
          {r.stage.stuck && "⚠ "}
          {r.stage.days === 0 ? "Today" : dayCount(r.stage.days)}
        </span>
      );
    case "steps":
      return r.stepsTotal ? <StepsProgress total={r.stepsTotal} done={r.stepsDone} /> : dash;
    case "documents":
      if (!r.docs) return <span className="text-muted-foreground">…</span>;
      if (!r.docs.total) return dash;
      return (
        <span className={r.docs.received === r.docs.total ? "font-medium text-emerald-700" : undefined}>
          {r.docs.received} of {r.docs.total} in
        </span>
      );
    case "followup":
      if (!r.followUp || isClosed(r.status)) return dash;
      return (
        <span className={r.followUp <= today ? "font-medium text-violet-700" : undefined} title={r.followUp <= today ? "Follow-up due" : undefined}>
          {formatDate(r.followUp)}
        </span>
      );
    case "priority":
      return r.priority === "normal" ? <span className="text-muted-foreground">Normal</span> : <PriorityBadge priority={r.priority} />;
    case "compliance":
      return r.compliance || <span className="text-muted-foreground">Ad-hoc</span>;
    case "gstin":
      return r.gstin ? <span className="font-mono text-xs">{r.gstin}</span> : dash;
    case "tags":
      return r.tags.length ? <Tags tags={r.tags} /> : dash;
    case "ack":
      return r.ack ? <span className="font-mono text-xs">{r.ack}</span> : dash;
    case "completed":
      return formatDate(r.completed) || dash;
    case "remarks":
      return r.remarks ? (
        <span className="line-clamp-2" title={r.remarks}>
          {r.remarks}
        </span>
      ) : (
        dash
      );
    case "source":
      return r.source === "recurring" ? "Recurring" : "Manual";
    case "created":
      return formatDate(r.created);
  }
}

/** Columns whose text may run over two lines; the rest stay on one. */
const WRAP: TaskColumn[] = ["task", "client", "compliance", "tags", "remarks"];

export function TaskTable({
  rows,
  today,
  sorted,
  sortHrefs,
  initialColumns,
  canAssign,
  canClose,
  canMap,
  users,
  reviewers,
  emptyText,
}: {
  rows: TableRow[];
  today: string;
  sorted: { column: TaskColumn; descending: boolean };
  /** Address of the list sorted by each column. */
  sortHrefs: Record<TaskColumn, string>;
  initialColumns: ColumnSetting[];
  canAssign: boolean;
  canClose: boolean;
  /** May change the reviewer saved on clients' compliances. */
  canMap: boolean;
  users: { id: string; name: string }[];
  reviewers: { id: string; name: string }[];
  emptyText: string;
}) {
  const router = useRouter();
  const { columns, save, preview, withWidth } = useColumns(TASK_COLUMN_SET, initialColumns);
  const shown = columns.filter((c) => c.shown);
  const changeColumns = (next: ColumnSetting[]) => {
    save(next);
    // Which documents came in is only read while that column shows.
    const docs = (l: ColumnSetting[]) => l.some((c) => c.key === "documents" && c.shown);
    if (docs(next) && !docs(columns)) router.refresh();
  };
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

      <div className="hidden flex-col gap-2 sm:flex">
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="text-xs text-muted-foreground">Click a heading to sort. Drag the line at its right edge to change the width.</p>
          <ColumnPicker set={TASK_COLUMN_SET} columns={columns} onChange={changeColumns} />
        </div>
        {/* Scrolls inside its own box, so the headings, the Task column and the sideways scroll bar stay in view. */}
        <TableScroll tall className="rounded-2xl border border-slate-200/70 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_30px_-18px_rgba(15,23,42,0.18)]">
          <table
            className="w-full table-fixed border-separate border-spacing-0 text-left text-sm"
            style={{ minWidth: 40 + shown.reduce((sum, c) => sum + c.width, 0) }}
          >
            <colgroup>
              <col style={{ width: 40 }} />
              {shown.map((c) => (
                <col key={c.key} style={{ width: c.width }} />
              ))}
              {/* Takes up the space left over, so each column keeps the width it was given. */}
              <col />
            </colgroup>
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-20 border-b bg-slate-50 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label="Tick all on this page"
                    checked={allPicked}
                    onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)))}
                  />
                </th>
                {shown.map((c) => (
                  <ColumnHeader
                    key={c.key}
                    set={TASK_COLUMN_SET}
                    column={c}
                    sorted={sorted.column === c.key ? (sorted.descending ? "down" : "up") : null}
                    href={sortHrefs[c.key]}
                    onPreview={(w) => preview(withWidth(c.key, w))}
                    onSave={(w) => save(withWidth(c.key, w))}
                    className={c.key === "task" ? "left-10 z-20" : undefined}
                  />
                ))}
                <th aria-hidden className="sticky top-0 z-10 border-b bg-slate-50 p-0" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const bg = picked.has(r.id) ? "bg-indigo-50" : "bg-card group-hover:bg-slate-50";
                return (
                  <tr key={r.id} className="group">
                    <td className={cn("sticky left-0 z-[5] border-b border-slate-100 px-3 py-2.5", bg)}>
                      <input type="checkbox" aria-label={`Tick ${r.title}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} />
                    </td>
                    {shown.map((c) => (
                      <td
                        key={c.key}
                        className={cn(
                          "overflow-hidden border-b border-slate-100 px-3 py-2.5",
                          WRAP.includes(c.key) ? "break-words" : "text-ellipsis whitespace-nowrap",
                          c.key === "task" && "sticky left-10 z-[5] border-r",
                          bg,
                        )}
                      >
                        <Cell column={c.key} r={r} today={today} />
                      </td>
                    ))}
                    <td className={cn("border-b border-slate-100 p-0", bg)} />
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="sticky left-0 px-4 py-8 text-center text-sm text-muted-foreground">{emptyText}</p>}
        </TableScroll>
      </div>
    </div>
  );
}
