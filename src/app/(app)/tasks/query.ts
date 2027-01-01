import "server-only";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { parsePeriodLabel, todayIst } from "@/lib/compliance";
import { DB_SORT, DEFAULT_TASK_SORT, isDescending, parseTaskSort, sortColumn, sortTasks, type TaskSort } from "@/lib/task-columns";
import {
  CLOSED_STATUSES,
  OPEN_STATUSES,
  STUCK_AFTER_DAYS,
  addDays,
  endOfWeek,
  isTaskStatus,
  type Priority,
  type TaskStatus,
} from "@/lib/tasks";
import type { Session } from "@/lib/session";
import type { GstinInfo } from "@/lib/gst";
import { can } from "@/lib/session";
import { TAG_MAX_LENGTH, cleanTag } from "@/lib/clients";
import { tagLiteral } from "../clients/query";

export type TaskFilters = {
  q: string;
  status: TaskStatus | "open" | "closed" | "all";
  staff: string; // user id, "none", or ""
  client: string; // client id or ""
  tag: string; // client tag or ""
  compliance: string; // compliance type id, "adhoc", or ""
  period: string;
  // overdue / week / soon: open tasks by due date. followup: waiting on client
  // with the next follow-up today or earlier. done: completed this month.
  // review: ready for review by me (or with no reviewer). stuck: open tasks
  // sitting in one status longer than STUCK_AFTER_DAYS.
  due: "" | "overdue" | "week" | "soon" | "followup" | "done" | "review" | "stuck";
  deleted: boolean; // partner only: deleted tasks, to restore them
  view: "list" | "board";
  sort: TaskSort; // column the list is sorted by, "-column" for the reverse
  page: number;
  me: string; // signed-in user (not part of the address)
  own: boolean; // no "See all tasks": only tasks assigned to me, except in "For my review"
};

export type TaskRow = {
  id: string;
  title: string;
  period_label: string | null;
  status: TaskStatus;
  priority: Priority;
  due_date: string | null;
  completed_on: string | null;
  acknowledgement_no: string | null;
  assigned_to: string | null;
  reviewer_id: string | null;
  client_id: string | null;
  compliance_type_id: string | null;
  gstin: string | null;
  source: "recurring" | "manual";
  next_follow_up_on: string | null;
  status_changed_at: string | null;
  is_deleted: boolean;
  steps_total: number;
  steps_done: number;
  remarks: string | null;
  created_at: string;
  clients: { name: string; client_code: string | null; tags: string[] | null } | null;
  compliance_types: { name: string } | null;
  /** Only when asked for (findTasks with docs). */
  task_documents?: { received: boolean }[];
};

export const TASK_LIST_COLUMNS =
  "id, title, period_label, status, priority, due_date, completed_on, acknowledgement_no, assigned_to, reviewer_id, client_id, compliance_type_id, gstin, source, next_follow_up_on, status_changed_at, is_deleted, steps_total, steps_done, remarks, created_at, clients(name, client_code, tags), compliance_types(name)";

export const PAGE_SIZE = 100;
export const DUE_FILTERS = ["overdue", "week", "soon", "followup", "done", "review", "stuck"] as const;
export const BOARD_LIMIT = 500;

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const UUID = /^[0-9a-f-]{36}$/i;

export function parseFilters(params: Params, session: Session): TaskFilters {
  const status = one(params.status);
  const due = one(params.due);
  const staff = one(params.staff);
  const compliance = one(params.compliance);
  return {
    q: one(params.q).trim().slice(0, 100),
    status: isTaskStatus(status) || ["closed", "all"].includes(status) ? (status as TaskFilters["status"]) : "open",
    staff: !can(session, "tasks_all") ? "" : staff === "none" || UUID.test(staff) ? staff : "",
    client: UUID.test(one(params.client)) ? one(params.client) : "",
    tag: cleanTag(one(params.tag)).slice(0, TAG_MAX_LENGTH),
    compliance: compliance === "adhoc" || UUID.test(compliance) ? compliance : "",
    period: one(params.period).trim().slice(0, 30),
    due: (DUE_FILTERS as readonly string[]).includes(due) ? (due as TaskFilters["due"]) : "",
    deleted: one(params.deleted) === "1" && can(session, "tasks_archive"),
    view: one(params.view) === "board" ? "board" : "list",
    sort: parseTaskSort(one(params.sort)),
    page: Math.max(1, Number.parseInt(one(params.page), 10) || 1),
    me: session.user.id,
    own: !can(session, "tasks_all"),
  };
}

/** The address of the task list with these filters (and some changed). */
export function taskListUrl(f: TaskFilters, changes: Partial<TaskFilters> = {}, path = "/tasks") {
  const m = { ...f, ...changes };
  const p = new URLSearchParams();
  if (m.q) p.set("q", m.q);
  if (m.status !== "open") p.set("status", m.status);
  if (m.staff) p.set("staff", m.staff);
  if (m.client) p.set("client", m.client);
  if (m.tag) p.set("tag", m.tag);
  if (m.compliance) p.set("compliance", m.compliance);
  if (m.period) p.set("period", m.period);
  if (m.due) p.set("due", m.due);
  if (m.deleted) p.set("deleted", "1");
  if (m.view !== "list") p.set("view", m.view);
  if (m.sort !== DEFAULT_TASK_SORT) p.set("sort", m.sort);
  if (m.page > 1) p.set("page", String(m.page));
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

export function hasFilters(f: TaskFilters) {
  return !!(f.q || f.status !== "open" || f.staff || f.client || f.tag || f.compliance || f.period || f.due || f.deleted);
}

/**
 * The "Stuck" cut-off for each open status: a task is stuck when it has sat in
 * that status since before this moment (STUCK_AFTER_DAYS, by India date, the
 * same rule as stageAge in src/lib/tasks.ts).
 */
export function stuckCutoffs(today: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(STUCK_AFTER_DAYS).map(([status, n]) => [status, new Date(`${addDays(today, 1 - n)}T00:00:00+05:30`).toISOString()]),
  );
}

/** Open tasks that are stuck (see stuckCutoffs), as a PostgREST "or" filter. */
export function stuckFilter(today: string) {
  return Object.entries(stuckCutoffs(today))
    .map(([status, at]) => `and(status.eq.${status},status_changed_at.lt.${at})`)
    .join(",");
}

/**
 * True when tasks found with the first filters (made before the permissions
 * were known) are also the right answer for the real ones, so the list need
 * not be fetched again. The usual difference is only `own`: then the answer
 * holds if everything came back in one page and all of it is this person's.
 */
export function sameResult(first: { f: TaskFilters; res: { tasks: TaskRow[]; count: number; error: string | null } }, f: TaskFilters) {
  if (JSON.stringify({ ...first.f, own: f.own }) !== JSON.stringify(f)) return false;
  if (first.f.own === f.own || f.due === "review") return true;
  const { tasks, count, error } = first.res;
  return !error && count === tasks.length && tasks.every((t) => t.assigned_to === f.me);
}

/**
 * Tasks matching the filters, in the chosen order. Row Level Security limits
 * staff to their own tasks and those they review. `docs` also reads which
 * documents have come in.
 */
export async function findTasks(f: TaskFilters, opts: { all?: boolean; limit?: number; docs?: boolean } = {}) {
  const supabase = await createClient();
  const today = todayIst();
  const column = sortColumn(f.sort);
  const dbSort = DB_SORT[column];
  // Reading documents inside the task request makes the database check them for
  // every matching task before it can sort (4 s for 5,600 tasks), unless the
  // order is the indexed due date. Otherwise they are read after, for the
  // tasks that need them, 150 tasks to a request.
  const wantDocs = opts.docs || column === "documents";
  const docsInside = wantDocs && f.sort === "due" && !f.tag && !opts.all;
  const withDocs = async (tasks: TaskRow[]) => {
    if (!wantDocs || docsInside || !tasks.length) return tasks;
    const parts: string[][] = [];
    for (let i = 0; i < tasks.length; i += 150) parts.push(tasks.slice(i, i + 150).map((t) => t.id));
    const byTask = new Map<string, { received: boolean }[]>();
    for (let i = 0; i < parts.length; i += 8) {
      const found = await Promise.all(
        parts.slice(i, i + 8).map((ids) =>
          fetchAll<{ task_id: string; received: boolean }>(() =>
            supabase
              .from("task_documents")
              .select("task_id, received")
              .eq("is_deleted", false)
              .in("task_id", ids)
              .order("id")
              .returns<{ task_id: string; received: boolean }[]>(),
          ),
        ),
      );
      if (found.some((r) => r.error)) return tasks; // the list still shows, without this column
      for (const d of found.flatMap((r) => r.data)) byTask.set(d.task_id, [...(byTask.get(d.task_id) ?? []), d]);
    }
    return tasks.map((t) => ({ ...t, task_documents: byTask.get(t.id) ?? [] }));
  };
  const build = () => {
    // With a tag, only tasks of clients that carry it (an inner join on the client).
    let columns = f.tag ? TASK_LIST_COLUMNS.replace("clients(", "clients!inner(") : TASK_LIST_COLUMNS;
    if (docsInside) columns += ", task_documents(received)";
    if (column === "assignee" || column === "reviewer")
      columns += `, ${column}:users!tasks_${column === "assignee" ? "assigned_to" : "reviewer_id"}_fkey(name)`;
    let q = supabase.from("tasks").select(columns, { count: "exact" }).eq("is_deleted", f.deleted);
    if (docsInside) q = q.eq("task_documents.is_deleted", false);
    if (f.tag) q = q.filter("clients.tags", "cs", tagLiteral(f.tag));
    // These pick their own status, so the status box is ignored.
    const ownStatus = f.due === "followup" || f.due === "done" || f.due === "review" || f.due === "stuck";
    if (f.due === "stuck") q = q.or(stuckFilter(today));
    else if (f.due === "review") q = q.eq("status", "ready_for_review").or(`reviewer_id.eq.${f.me},reviewer_id.is.null`);
    else if (ownStatus) q = q.eq("status", f.due === "done" ? "filed" : "waiting_on_client");
    else if (f.status === "open") q = q.in("status", OPEN_STATUSES);
    else if (f.status === "closed") q = q.in("status", CLOSED_STATUSES);
    else if (f.status !== "all") q = q.eq("status", f.status);
    // Row Level Security also returns tasks this person reviews; those belong
    // under "For my review", not in their own work (dashboard_summary counts the same).
    if (f.own && f.due !== "review") q = q.eq("assigned_to", f.me);
    if (f.staff === "none") q = q.is("assigned_to", null);
    else if (f.staff) q = q.eq("assigned_to", f.staff);
    if (f.client) q = q.eq("client_id", f.client);
    if (f.compliance === "adhoc") q = q.is("compliance_type_id", null);
    else if (f.compliance) q = q.eq("compliance_type_id", f.compliance);
    if (f.period) q = q.ilike("period_label", f.period.replace(/[%_\\]/g, "\\$&"));
    if (f.due === "followup") q = q.lte("next_follow_up_on", today);
    else if (f.due === "done") q = q.gte("completed_on", `${today.slice(0, 8)}01`).lte("completed_on", today);
    else if (f.due && !ownStatus) {
      // Due filters only make sense for open work.
      q = q.in("status", OPEN_STATUSES);
      if (f.due === "overdue") q = q.lt("due_date", today);
      if (f.due === "week") q = q.gte("due_date", today).lte("due_date", endOfWeek(today));
      if (f.due === "soon") q = q.gte("due_date", today).lte("due_date", addDays(today, 3));
    }
    if (f.q) {
      // Every word in the title, or the text in the GSTIN.
      const words = f.q.replace(/[%_*\\(),.:"]/g, " ").split(/\s+/).filter(Boolean);
      if (words.length) {
        const title = words.map((w) => `title.ilike.*${w}*`).join(",");
        q = q.or(`and(${title}),gstin.ilike.*${words.join("")}*`);
      }
    }
    // Blanks last in both directions; then by due date, title.
    if (dbSort) q = q.order(dbSort, { ascending: !isDescending(f.sort), nullsFirst: false });
    if (column !== "due") q = q.order("due_date", { ascending: true, nullsFirst: false });
    if (column !== "task") q = q.order("title");
    return q.order("id");
  };

  const size = opts.limit ?? PAGE_SIZE;
  const from = opts.limit ? 0 : (f.page - 1) * PAGE_SIZE;

  if (opts.all || !dbSort) {
    // Everything that matches: for Excel, or to sort by something the database
    // cannot. The first 1,000 also give the count, the rest come together.
    const read = (at: number) => build().range(at, at + 999).returns<TaskRow[]>();
    const first = await read(0);
    const count = first.count ?? 0;
    const starts = Array.from({ length: Math.max(0, Math.ceil(count / 1000) - 1) }, (_, i) => (i + 1) * 1000);
    const parts = [first, ...(await Promise.all(starts.map(read)))];
    const failed = parts.find((p) => p.error);
    let out = parts.flatMap((p) => p.data ?? []);
    if (failed?.error) return { tasks: out, count: out.length, error: failed.error.message };
    if (opts.all || column === "documents") out = await withDocs(out);
    if (!dbSort) out = sortTasks(out, f.sort, (label) => parsePeriodLabel(label)?.start ?? null);
    if (opts.all) return { tasks: out, count: out.length, error: null };
    const page = out.slice(from, from + size);
    return { tasks: column === "documents" ? page : await withDocs(page), count, error: null };
  }

  const { data, count, error } = await build().range(from, from + size - 1).returns<TaskRow[]>();
  return { tasks: await withDocs(data ?? []), count: count ?? 0, error: error?.message ?? null };
}

/** Active, not deleted clients for pick lists. */
export async function clientOptions(opts: { gstins?: boolean } = {}) {
  const supabase = await createClient();
  type Option = { id: string; name: string; client_code: string | null; default_staff_id: string | null; default_reviewer_id?: string | null; gstins?: string[]; gstin_info?: GstinInfo };
  const { data } = await fetchAll<Option>(
    () =>
      supabase
        .from("clients")
        .select(opts.gstins ? "id, name, client_code, default_staff_id, default_reviewer_id, gstins, gstin_info" : "id, name, client_code, default_staff_id")
        .eq("is_deleted", false)
        .eq("active", true)
        .order("name")
        .order("id")
        .returns<Option[]>(),
    5000,
  );
  return data;
}

/** Firm users (for assignee and reviewer lists and showing names). */
export async function userOptions() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("users")
    .select("id, name, role, active")
    .eq("is_deleted", false)
    .order("name")
    .returns<{ id: string; name: string; role: "partner" | "manager" | "staff"; active: boolean }[]>();
  return data ?? [];
}
