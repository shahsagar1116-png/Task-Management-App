import { TableScroll } from "@/components/ui/table-scroll";
import Form from "next/form";
import Link from "next/link";
import { cookies } from "next/headers";
import { FilterBar } from "@/components/ui/filter-bar";
import { provisionalSession, requireSession, can } from "@/lib/session";
import { fyStartYear, periodsForFy, todayIst } from "@/lib/compliance";
import { CLOSED_STATUSES, OPEN_STATUSES, TASK_STATUSES, TASK_STATUS_LABELS, STUCK_AFTER_DAYS, stageAge, type TaskStatus } from "@/lib/tasks";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import {
  DEFAULT_TASK_SORT,
  TASK_COLUMNS,
  TASK_COLUMN_SET,
  columnLabel,
  isDescending,
  nextTaskSort,
  sortColumn,
  sortDirectionText,
  type TaskColumn,
  type TaskSort,
} from "@/lib/task-columns";
import { readColumns } from "@/lib/table-columns";
import { canReview } from "@/lib/reviewers";
import {
  BOARD_LIMIT,
  PAGE_SIZE,
  findTasks,
  hasFilters,
  sameResult,
  parseFilters,
  taskListUrl,
  type TaskFilters,
  type TaskRow,
} from "./query";
import { TaskTable, type TableRow } from "./task-table";
import { pageLists } from "../page-lists";
import { DueDate, PriorityBadge, StageAge, StepsProgress } from "./ui";
import { Avatar } from "@/components/ui/avatar";

export const metadata = { title: "Tasks" };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // One round of requests: the login check, the pick lists (one request) and
  // the task list all start together. The task list starts with filters read
  // from the address as if every option were allowed; if the person's real
  // permissions change the filters (rare), it is fetched again.
  const paramsP = searchParams;
  // The person's column set-up. Which documents came in is only read when
  // that column is shown.
  const columns = readColumns(TASK_COLUMN_SET, (await cookies()).get(TASK_COLUMN_SET.cookie)?.value);
  const findOptions = (f: TaskFilters) =>
    f.view === "board" ? { limit: BOARD_LIMIT } : { docs: columns.some((c) => c.key === "documents" && c.shown) };
  const firstP = Promise.all([provisionalSession(), paramsP]).then(([p, params]) => {
    if (!p) return null;
    const f = parseFilters(params, p);
    return findTasks(f, findOptions(f)).then((res) => ({ f, res }));
  });
  const [session, params, lists, first] = await Promise.all([
    requireSession(),
    paramsP,
    pageLists({ users: true, clients: true, tags: true, types: true }),
    firstP,
  ]);
  const seesAll = can(session, "tasks_all");
  const f = parseFilters(params, session);
  const today = todayIst();
  const { tasks, count, error } =
    first && sameResult(first, f)
      ? first.res
      : await findTasks(f, findOptions(f));
  const { users, clients, tags, types } = lists;
  const userName = new Map(users.map((u) => [u.id, u.name]));
  // Period choices: last, this and next financial year, in the same format as tasks.
  const fy = fyStartYear(today);
  const years = [fy - 1, fy, fy + 1];
  const periodGroups: [string, string[]][] = [
    ["Months", years.flatMap((y) => periodsForFy("monthly", y).map((p) => p.label))],
    ["Quarters", years.flatMap((y) => periodsForFy("quarterly", y).map((p) => p.label))],
    ["Half-years", years.flatMap((y) => periodsForFy("half-yearly", y).map((p) => p.label))],
    ["Financial years", years.map((y) => periodsForFy("annual", y, "FY")[0].label)],
    ["Assessment years", years.map((y) => periodsForFy("annual", y, "AY")[0].label)],
  ];
  const knownPeriod = periodGroups.some(([, list]) => list.includes(f.period));
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  const rows: TableRow[] = tasks.map((t: TaskRow) => ({
    id: t.id,
    title: t.title,
    client: t.clients ? t.clients.name : "",
    code: t.clients?.client_code ?? "",
    tags: t.clients?.tags ?? [],
    compliance: t.compliance_types?.name ?? "",
    gstin: t.gstin ?? "",
    docs: t.task_documents ? { total: t.task_documents.length, received: t.task_documents.filter((d) => d.received).length } : null,
    followUp: t.next_follow_up_on,
    completed: t.completed_on,
    remarks: t.remarks ?? "",
    source: t.source,
    created: t.created_at,
    clientId: t.client_id,
    period: t.period_label ?? "",
    status: t.status,
    priority: t.priority,
    due: t.due_date,
    assignee: t.assigned_to ? (userName.get(t.assigned_to) ?? "") : "Not assigned",
    reviewer: t.reviewer_id ? (userName.get(t.reviewer_id) ?? "") : "",
    ack: t.status === "filed" ? (t.acknowledgement_no ?? "") : "",
    deleted: t.is_deleted,
    stepsTotal: t.steps_total,
    stepsDone: t.steps_done,
    stage: stageAge(t.status, t.status_changed_at, today),
  }));

  const quick: { label: string; changes: Parameters<typeof taskListUrl>[1] }[] = [
    { label: "All open", changes: { status: "open", due: "" } },
    { label: "Overdue", changes: { status: "open", due: "overdue" } },
    { label: "Due this week", changes: { status: "open", due: "week" } },
    { label: "Waiting on client", changes: { status: "waiting_on_client", due: "" } },
    { label: "Ready for review", changes: { status: "ready_for_review", due: "" } },
    ...(can(session, "tasks_close") ? [{ label: "For my review", changes: { status: "open" as const, due: "review" as const } }] : []),
    { label: "Stuck", changes: { status: "open", due: "stuck" } },
    ...(seesAll ? [{ label: "Not assigned", changes: { status: "open" as const, due: "" as const, staff: "none" } }] : []),
  ];

  // Filters set in the (closed) Filters panel, shown as removable chips so
  // nothing hidden is forgotten. Status and Due are left out when a quick
  // button above already shows them.
  const quickActive = quick.some((q) => taskListUrl(f, { ...q.changes, page: 1 }) === taskListUrl(f, { page: 1 }));
  const dueLabels: Record<string, string> = {
    overdue: "Overdue",
    week: "Due this week",
    soon: "Due in next 3 days",
    followup: "Follow-up due today",
    done: "Completed this month",
    review: "For my review",
    stuck: "Stuck",
  };
  const statusLabel = (s: TaskFilters["status"]) =>
    s === "closed" ? "All closed" : s === "all" ? "Everything" : s === "open" ? "All open" : TASK_STATUS_LABELS[s];
  const activeFilters: { label: string; remove: Partial<TaskFilters> }[] = [
    ...(!quickActive && f.status !== "open" ? [{ label: `Status: ${statusLabel(f.status)}`, remove: { status: "open" as const } }] : []),
    ...(!quickActive && f.due ? [{ label: dueLabels[f.due], remove: { due: "" as const } }] : []),
    ...(f.staff && !(quickActive && f.staff === "none")
      ? [{ label: `Assigned to: ${f.staff === "none" ? "Not assigned" : (userName.get(f.staff) ?? "Someone")}`, remove: { staff: "" } }]
      : []),
    ...(f.client ? [{ label: `Client: ${clients.find((c) => c.id === f.client)?.name ?? "One client"}`, remove: { client: "" } }] : []),
    ...(f.tag ? [{ label: `Tag: ${f.tag}`, remove: { tag: "" } }] : []),
    ...(f.compliance
      ? [{ label: f.compliance === "adhoc" ? "Ad-hoc tasks" : (types.find((t) => t.id === f.compliance)?.name ?? "Compliance"), remove: { compliance: "" } }]
      : []),
    ...(f.period ? [{ label: `Period: ${f.period}`, remove: { period: "" } }] : []),
    ...(f.deleted ? [{ label: "Archived shown", remove: { deleted: false } }] : []),
  ];

  const sortHrefs = Object.fromEntries(
    TASK_COLUMNS.map((c) => [c.key, taskListUrl(f, { sort: nextTaskSort(f.sort, c.key), page: 1 })]),
  ) as Record<TaskColumn, string>;
  const sortText = (s: TaskSort) => `${columnLabel(sortColumn(s))}, ${sortDirectionText(s)}`;
  const cleared = taskListUrl({ ...f, q: "", status: "open", staff: "", client: "", tag: "", compliance: "", period: "", due: "", deleted: false, page: 1 });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">{seesAll ? "Tasks" : "My tasks"}</h1>
        <div className="flex rounded-xl bg-slate-200/60 p-1 text-sm">
          {(["list", "board"] as const).map((v) => (
            <Link
              key={v}
              href={taskListUrl(f, { view: v, page: 1 })}
              className={cn("rounded-lg px-3.5 py-1 font-medium transition", f.view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}
            >
              {v === "list" ? "List" : "Board"}
            </Link>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Link href="/tasks/new" className={buttonVariants()}>
            New task
          </Link>
          {can(session, "generate_tasks") && (
            <Link href="/tasks/generate" className={buttonVariants({ variant: "outline" })}>
              Generate tasks
            </Link>
          )}
          <a href={taskListUrl({ ...f, page: 1 }, {}, "/tasks/export")} className={buttonVariants({ variant: "outline" })}>
            Export to Excel
          </a>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        {quick.map((q) => {
          const active = taskListUrl(f, { ...q.changes, page: 1 }) === taskListUrl(f, { page: 1 });
          return (
            <Link
              key={q.label}
              href={taskListUrl(f, { ...q.changes, page: 1 })}
              className={cn(
                "rounded-full border px-3.5 py-1.5 font-medium transition",
                active
                  ? "border-indigo-600 bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900",
              )}
            >
              {q.label}
            </Link>
          );
        })}
      </div>

      <Card>
        <CardContent className="p-3 sm:p-4">
          <Form key={JSON.stringify(params)} action="/tasks">
            {f.view === "board" && <input type="hidden" name="view" value="board" />}
            <FilterBar
              activeCount={activeFilters.length}
              bar={
                <>
                  <Input
                    id="q"
                    name="q"
                    defaultValue={f.q}
                    aria-label="Search title"
                    placeholder="Search title, e.g. GSTR-3B, notice or a GSTIN"
                    className="min-w-0 flex-1 basis-56"
                  />
                  <Button type="submit">Search</Button>
                </>
              }
              end={
                <>
                  {(hasFilters(f) || f.q) && (
                    <Link href={cleared} className={buttonVariants({ variant: "ghost" })}>
                      Clear
                    </Link>
                  )}
                  <span className="ml-auto text-sm text-muted-foreground">
                    {count === 0
                      ? "No tasks"
                      : f.view === "board"
                        ? `${count} task${count === 1 ? "" : "s"}${count > BOARD_LIMIT ? ` (first ${BOARD_LIMIT} shown)` : ""}`
                        : `Showing ${(f.page - 1) * PAGE_SIZE + 1}–${Math.min(count, f.page * PAGE_SIZE)} of ${count}`}
                  </span>
                </>
              }
              panel={
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="status">Status</Label>
                  <Select id="status" name="status" defaultValue={f.status}>
                    <option value="open">All open</option>
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {TASK_STATUS_LABELS[s]}
                      </option>
                    ))}
                    <option value="closed">All closed</option>
                    <option value="all">Everything</option>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="due">Due</Label>
                  <Select id="due" name="due" defaultValue={f.due}>
                    <option value="">Any time</option>
                    <option value="overdue">Overdue</option>
                    <option value="week">Due this week</option>
                    <option value="soon">Due in next 3 days</option>
                    <option value="followup">Follow-up due today</option>
                    <option value="done">Completed this month</option>
                    <option value="review">For my review</option>
                    <option value="stuck">Stuck (no movement for days)</option>
                  </Select>
                </div>
                {seesAll && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="staff">Assigned to</Label>
                    <Select id="staff" name="staff" defaultValue={f.staff}>
                      <option value="">Anyone</option>
                      <option value="none">Not assigned</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                          {u.active ? "" : " (inactive)"}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="client">Client</Label>
                  <Select id="client" name="client" defaultValue={f.client}>
                    <option value="">All clients</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.client_code ? ` (${c.client_code})` : ""}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="tag">Client tag</Label>
                  <Select id="tag" name="tag" defaultValue={f.tag}>
                    <option value="">Any tag</option>
                    {f.tag && !tags.some((t) => t.tag === f.tag) && <option value={f.tag}>{f.tag}</option>}
                    {tags.map((t) => (
                      <option key={t.tag} value={t.tag}>
                        {t.tag}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="compliance">Compliance</Label>
                  <Select id="compliance" name="compliance" defaultValue={f.compliance}>
                    <option value="">All</option>
                    <option value="adhoc">Ad-hoc tasks (no compliance)</option>
                    {types.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="period">Period</Label>
                  <Select id="period" name="period" defaultValue={f.period}>
                    <option value="">All periods</option>
                    {f.period && !knownPeriod && <option value={f.period}>{f.period}</option>}
                    {periodGroups.map(([label, list]) => (
                      <optgroup key={label} label={label}>
                        {list.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="sort">Sort by</Label>
                  <Select id="sort" name="sort" defaultValue={f.sort}>
                    {TASK_COLUMNS.flatMap((c) => [c.key, `-${c.key}`] as TaskSort[]).map((s) => (
                      <option key={s} value={s}>
                        {sortText(s)}
                      </option>
                    ))}
                  </Select>
                </div>
                {can(session, "tasks_archive") && (
                  <label className="flex items-end gap-2 pb-2 text-sm">
                    <input type="checkbox" name="deleted" value="1" defaultChecked={f.deleted} />
                    Show archived tasks
                  </label>
                )}
                  <div className="flex items-end sm:col-span-2 lg:col-span-4">
                    <Button type="submit">Apply filters</Button>
                  </div>
                </div>
              }
            />
            {(activeFilters.length > 0 || f.sort !== DEFAULT_TASK_SORT) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                {f.sort !== DEFAULT_TASK_SORT && (
                  <>
                    <span className="text-muted-foreground">Sorted by:</span>
                    <Link
                      href={taskListUrl(f, { sort: DEFAULT_TASK_SORT, page: 1 })}
                      title="Back to sorting by due date"
                      className="mr-2 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-200"
                    >
                      {sortText(f.sort)}
                      <span aria-hidden className="text-slate-400">×</span>
                    </Link>
                  </>
                )}
                {activeFilters.length > 0 && <span className="text-muted-foreground">Filtered by:</span>}
                {activeFilters.map((a) => (
                  <Link
                    key={a.label}
                    href={taskListUrl(f, { ...a.remove, page: 1 })}
                    title="Remove this filter"
                    className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 font-medium text-indigo-700 ring-1 ring-inset ring-indigo-100 hover:bg-indigo-100"
                  >
                    {a.label}
                    <span aria-hidden className="text-indigo-400">×</span>
                  </Link>
                ))}
              </div>
            )}
          </Form>
        </CardContent>
      </Card>

      {f.due === "stuck" && (
        <Alert tone="info">
          Open tasks with no status change for a while: Not started or In progress for {STUCK_AFTER_DAYS.in_progress}+ days,
          Waiting on client for {STUCK_AFTER_DAYS.waiting_on_client}+ days, Ready for review for {STUCK_AFTER_DAYS.ready_for_review}+
          days.
        </Alert>
      )}
      {f.due === "review" && (
        <Alert tone="info">Tasks ready for review where you are the reviewer (or no reviewer is set). Open one to approve or send it back.</Alert>
      )}
      {params.removed === "1" && <Alert tone="success">Task archived. Tick “Show archived tasks” to bring it back.</Alert>}
      {error && <Alert tone="error">Could not load tasks: {error}</Alert>}

      {f.view === "list" ? (
        <TaskTable
          rows={rows}
          today={today}
          sorted={{ column: sortColumn(f.sort), descending: isDescending(f.sort) }}
          sortHrefs={sortHrefs}
          initialColumns={columns}
          canAssign={can(session, "tasks_assign")}
          canClose={can(session, "tasks_close")}
          canMap={can(session, "compliance_mapping")}
          users={users.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name }))}
          reviewers={users.filter(canReview).map((u) => ({ id: u.id, name: u.name }))}
          emptyText={hasFilters(f) ? "No tasks match these filters." : "No open tasks. Click “New task” to add one."}
        />
      ) : (
        <Board rows={rows} today={today} status={f.status} />
      )}

      {f.view === "list" && pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          {f.page > 1 && (
            <Link href={taskListUrl(f, { page: f.page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Previous
            </Link>
          )}
          <span>
            Page {f.page} of {pages}
          </span>
          {f.page < pages && (
            <Link href={taskListUrl(f, { page: f.page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Next
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Board view (T2): one column per status. From tablet size up it scrolls inside its
 * own box like the list (bars at the side and bottom, status headings stay in view);
 * phones swipe from column to column and scroll the page.
 */
function Board({ rows, today, status }: { rows: TableRow[]; today: string; status: string }) {
  const columns: TaskStatus[] =
    status === "open" ? OPEN_STATUSES : status === "closed" ? CLOSED_STATUSES : status === "all" ? [...TASK_STATUSES] : [status as TaskStatus];
  return (
    <div className="-mx-4 sm:mx-0">
      <TableScroll tall className="px-4 pb-2 max-sm:max-h-none max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4 sm:px-0">
        <div className="flex w-max gap-3">
          {columns.map((s) => {
            const items = rows.filter((r) => r.status === s);
            return (
              <div key={s} className="flex w-[85vw] max-w-xs shrink-0 snap-start flex-col gap-2 rounded-2xl bg-slate-100 p-2.5 ring-1 ring-inset ring-slate-200/70 sm:w-72">
                <div className="sticky top-0 z-10 -mx-2 -mt-2 flex items-center justify-between rounded-t-lg bg-slate-100 px-3 pb-1.5 pt-2 text-sm font-medium">
                  {TASK_STATUS_LABELS[s]}
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 shadow-sm">{items.length}</span>
                </div>
                {items.map((r) => (
                  <Link key={r.id} href={`/tasks/${r.id}`} className="flex flex-col gap-1 rounded-xl border border-slate-200/80 bg-card p-3 text-sm shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md">
                    <span className="font-medium">
                      {r.title} <PriorityBadge priority={r.priority} />
                    </span>
                    <span className="text-xs text-muted-foreground">{r.client}</span>
                    {r.ack && <span className="font-mono text-xs text-muted-foreground">ARN {r.ack}</span>}
                    <StepsProgress total={r.stepsTotal} done={r.stepsDone} />
                    <StageAge stage={r.stage} status={r.status} />
                    <span className="mt-1 flex items-center justify-between text-xs">
                      <DueDate due={r.due} status={r.status} today={today} />
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        {r.assignee !== "Not assigned" && <Avatar name={r.assignee} size="xs" />}
                        {r.assignee}
                      </span>
                    </span>
                  </Link>
                ))}
                {items.length === 0 && <p className="px-1 py-4 text-center text-xs text-muted-foreground">None</p>}
              </div>
            );
          })}
        </div>
      </TableScroll>
    </div>
  );
}
