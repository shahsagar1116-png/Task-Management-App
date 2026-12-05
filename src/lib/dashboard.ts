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
export type GridClient = { id: string; name: string; code: string | null };
export type GridCell = { taskId: string; status: TaskStatus; due: string | null; overdue: boolean } | null;
export type GridRow = { client: GridClient; cells: GridCell[] };

/**
 * Compliance-wise status grid (spec D2): one row per client, one column per
 * period of the financial year. Clients come from the mapping and from any
 * task of that compliance in the year, sorted by name.
 */
export function buildGrid(opts: {
  /** Period labels of the year, in order (periodsForFy). */
  periods: string[];
  clients: GridClient[];
  tasks: (GridTask & { client: GridClient })[];
  today: string;
}): { periods: string[]; rows: GridRow[] } {
  const { periods } = opts;
  const byClient = new Map<string, GridClient>();
  for (const c of opts.clients) byClient.set(c.id, c);
  const cell = new Map<string, GridTask>();
  for (const t of opts.tasks) {
    if (!periods.includes(t.period_label)) continue;
    if (!byClient.has(t.client_id)) byClient.set(t.client_id, t.client);
    cell.set(`${t.client_id}|${t.period_label}`, t);
  }
  const rows = [...byClient.values()]
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
    .map((client) => ({
      client,
      cells: periods.map((p) => {
        const t = cell.get(`${client.id}|${p}`);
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
