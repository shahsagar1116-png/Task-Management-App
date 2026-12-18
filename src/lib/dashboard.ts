// Dashboard helpers (spec Section 6.6). Pure functions so they can be tested
// without a database (type-only imports, so the unit tests can load it).
import type { TaskStatus } from "@/lib/tasks";

/** What dashboard_summary() (0008_phase6_dashboard.sql) returns. */
export type DashboardSummary = {
  today: string;
  overdue: number;
  due_this_week: number;
  waiting_on_client: number;
  ready_for_review: number;
  completed_this_month: number;
  follow_ups_today: number;
  workload: { user_id: string | null; open: number; overdue: number }[];
};

export const EMPTY_SUMMARY: DashboardSummary = {
  today: "",
  overdue: 0,
  due_this_week: 0,
  waiting_on_client: 0,
  ready_for_review: 0,
  completed_this_month: 0,
  follow_ups_today: 0,
  workload: [],
};

/** Short words that fit in a grid cell. */
export const GRID_LABELS: Record<TaskStatus, string> = {
  not_started: "To do",
  waiting_on_client: "Waiting",
  in_progress: "WIP",
  ready_for_review: "Review",
  filed: "Filed",
  not_applicable: "N/A",
};

const OPEN: TaskStatus[] = ["not_started", "waiting_on_client", "in_progress", "ready_for_review"];

export type GridTask = {
  id: string;
  client_id: string;
  period_label: string;
  status: TaskStatus;
  due_date: string | null;
};
/**
 * One grid row: a client, or one GSTIN of a client with more than one GSTIN
 * (gstin set, label = the GSTIN's short name or the GSTIN itself).
 */
export type GridClient = { id: string; name: string; code: string | null; gstin?: string | null; gstinLabel?: string | null };
export type GridCell = { taskId: string; status: TaskStatus; due: string | null; overdue: boolean } | null;
export type GridRow = { client: GridClient; cells: GridCell[] };

/**
 * Compliance-wise status grid (spec D2): one row per client (per GSTIN for a
 * client with more than one), one column per period of the financial year.
 * Rows come from the mapping and from any task of that compliance in the year,
 * sorted by name.
 */
export function buildGrid(opts: {
  /** Period labels of the year, in order (periodsForFy). */
  periods: string[];
  clients: GridClient[];
  tasks: (GridTask & { client: GridClient })[];
  today: string;
}): { periods: string[]; rows: GridRow[] } {
  const { periods } = opts;
  const rowKey = (c: GridClient) => `${c.id}|${c.gstin ?? ""}`;
  const byClient = new Map<string, GridClient>();
  for (const c of opts.clients) byClient.set(rowKey(c), c);
  const cell = new Map<string, GridTask>();
  for (const t of opts.tasks) {
    if (!periods.includes(t.period_label)) continue;
    const key = rowKey(t.client);
    if (!byClient.has(key)) byClient.set(key, t.client);
    cell.set(`${key}|${t.period_label}`, t);
  }
  const rows = [...byClient.values()]
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
        a.id.localeCompare(b.id) ||
        (a.gstinLabel ?? a.gstin ?? "").localeCompare(b.gstinLabel ?? b.gstin ?? "", "en", { sensitivity: "base" }),
    )
    .map((client) => ({
      client,
      cells: periods.map((p) => {
        const t = cell.get(`${rowKey(client)}|${p}`);
        if (!t) return null;
        return {
          taskId: t.id,
          status: t.status,
          due: t.due_date,
          overdue: OPEN.includes(t.status) && !!t.due_date && t.due_date < opts.today,
        };
      }),
    }));
  return { periods, rows };
}

/** How busy a person is compared with the rest of the team. */
export type LoadLevel = "free" | "room" | "balanced" | "heavy";
export const LOAD_LABELS: Record<LoadLevel, string> = {
  free: "Free",
  room: "Has room",
  balanced: "Balanced",
  heavy: "Overloaded",
};

export type CapacityTask = { assigned_to: string | null; status: TaskStatus; due_date: string | null };
export type CapacityRow = {
  user_id: string | null;
  name: string;
  role: string | null;
  open: number;
  byStatus: Record<"not_started" | "in_progress" | "waiting_on_client" | "ready_for_review", number>;
  dueThisWeek: number;
  overdue: number;
  level: LoadLevel;
};

/**
 * Team capacity: open tasks per person, split by status, with how many are
 * due this week and overdue (same rules as the task list filters). Every
 * active person is listed, including those with nothing on their plate, so the
 * partner can see who is free. "Not assigned" is added only when such tasks exist.
 * The load level compares a person's open tasks with the team average.
 */
export function buildCapacity(opts: {
  users: { id: string; name: string; role: string; active: boolean }[];
  tasks: CapacityTask[];
  today: string;
  /** Last day of "due this week" (endOfWeek(today)). */
  weekEnd: string;
}): { rows: CapacityRow[]; average: number } {
  const { today, weekEnd } = opts;
  const rows = new Map<string | null, CapacityRow>();
  const blank = (user_id: string | null, name: string, role: string | null): CapacityRow => ({
    user_id,
    name,
    role,
    open: 0,
    byStatus: { not_started: 0, in_progress: 0, waiting_on_client: 0, ready_for_review: 0 },
    dueThisWeek: 0,
    overdue: 0,
    level: "free",
  });
  for (const u of opts.users) if (u.active) rows.set(u.id, blank(u.id, u.name, u.role));
  const byId = new Map(opts.users.map((u) => [u.id, u]));
  for (const t of opts.tasks) {
    if (!OPEN.includes(t.status)) continue;
    let r = rows.get(t.assigned_to);
    if (!r) {
      // Tasks still sitting with someone who is no longer active, or with nobody.
      const u = t.assigned_to ? byId.get(t.assigned_to) : undefined;
      r = blank(t.assigned_to, t.assigned_to ? (u?.name ?? "Unknown") : "Not assigned", u?.role ?? null);
      rows.set(t.assigned_to, r);
    }
    r.open += 1;
    r.byStatus[t.status as keyof CapacityRow["byStatus"]] += 1;
    if (t.due_date && t.due_date < today) r.overdue += 1;
    else if (t.due_date && t.due_date <= weekEnd) r.dueThisWeek += 1;
  }
  const people = [...rows.values()].filter((r) => r.user_id !== null);
  const average = people.length ? people.reduce((s, r) => s + r.open, 0) / people.length : 0;
  for (const r of rows.values()) {
    r.level =
      r.open === 0 ? "free" : r.open >= average * 1.5 && r.open - average >= 3 ? "heavy" : r.open <= average * 0.6 ? "room" : "balanced";
  }
  const list = [...rows.values()].sort((a, b) => {
    if ((a.user_id === null) !== (b.user_id === null)) return a.user_id === null ? 1 : -1;
    return b.open - a.open || b.overdue - a.overdue || a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  });
  return { rows: list, average };
}
