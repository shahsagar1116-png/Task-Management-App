// Columns of the task list: which there are, how each person has set them up
// (shown, order, width; see table-columns.ts) and how the list is sorted by them.
import { labelOf, type ColumnSet, type ColumnSetting as Setting } from "./table-columns.ts";

export const TASK_COLUMNS = [
  // key, heading, starting width in pixels, shown to begin with
  { key: "task", label: "Task", width: 225, shown: true },
  // "Code" is the client code.
  { key: "code", label: "Code", width: 85, shown: true },
  { key: "client", label: "Client", width: 200, shown: true },
  { key: "period", label: "Period", width: 100, shown: true },
  { key: "due", label: "Due date", width: 210, shown: true },
  { key: "status", label: "Status", width: 155, shown: true },
  { key: "assignee", label: "Assigned to", width: 135, shown: true },
  { key: "reviewer", label: "Reviewer", width: 130, shown: true },
  { key: "stage", label: "Days in status", width: 150, shown: true },
  { key: "steps", label: "Work steps", width: 155, shown: true },
  { key: "documents", label: "Documents", width: 135, shown: true },
  { key: "followup", label: "Next follow-up", width: 155, shown: true },
  { key: "priority", label: "Priority", width: 100, shown: true },
  { key: "compliance", label: "Compliance", width: 190, shown: false },
  { key: "gstin", label: "GSTIN", width: 180, shown: false },
  { key: "tags", label: "Client tags", width: 170, shown: false },
  { key: "ack", label: "ARN / Ack. no.", width: 170, shown: true },
  { key: "completed", label: "Filed on", width: 115, shown: true },
  { key: "remarks", label: "Remarks", width: 220, shown: false },
  { key: "source", label: "Source", width: 110, shown: false },
  { key: "created", label: "Created on", width: 120, shown: false },
] as const;

export type TaskColumn = (typeof TASK_COLUMNS)[number]["key"];
export type ColumnSetting = Setting<TaskColumn>;

export const TASK_COLUMN_SET: ColumnSet<TaskColumn> = { cookie: "task_columns", columns: TASK_COLUMNS };

const isColumn = (k: string): k is TaskColumn => TASK_COLUMNS.some((c) => c.key === k);
export const columnLabel = (k: TaskColumn) => labelOf(TASK_COLUMN_SET, k);

// ---------- Sorting ----------

/** A column, or "-column" for the reverse order. */
export type TaskSort = TaskColumn | `-${TaskColumn}`;
export const DEFAULT_TASK_SORT: TaskSort = "due";

export function parseTaskSort(v: string): TaskSort {
  return isColumn(v.replace(/^-/, "")) ? (v as TaskSort) : DEFAULT_TASK_SORT;
}
export const sortColumn = (s: TaskSort) => s.replace(/^-/, "") as TaskColumn;
export const isDescending = (s: TaskSort) => s.startsWith("-");
/** Clicking a heading sorts by it; clicking it again reverses the order. */
export const nextTaskSort = (s: TaskSort, column: TaskColumn): TaskSort => (s === column ? `-${column}` : column);

/** What the two directions mean for a column, in plain words. */
export function sortDirectionText(s: TaskSort): string {
  const words: Partial<Record<TaskColumn, [string, string]>> = {
    due: ["earliest first", "latest first"],
    followup: ["earliest first", "latest first"],
    completed: ["earliest first", "latest first"],
    created: ["oldest first", "newest first"],
    period: ["oldest first", "newest first"],
    status: ["Not started first", "Closed first"],
    priority: ["high first", "low first"],
    stage: ["fewest days first", "most days first"],
    steps: ["least done first", "most done first"],
    documents: ["least received first", "most received first"],
  };
  return (words[sortColumn(s)] ?? ["A to Z", "Z to A"])[isDescending(s) ? 1 : 0];
}

/**
 * Columns the database can sort itself. The others need an order the database
 * does not know (workflow order, calendar order of periods, share done) and
 * are sorted in memory by sortTasks.
 */
export const DB_SORT: Partial<Record<TaskColumn, string>> = {
  task: "title",
  code: "clients(client_code)",
  client: "clients(name)",
  due: "due_date",
  assignee: "assignee(name)",
  reviewer: "reviewer(name)",
  followup: "next_follow_up_on",
  compliance: "compliance_types(name)",
  gstin: "gstin",
  ack: "acknowledgement_no",
  completed: "completed_on",
  remarks: "remarks",
  source: "source",
  created: "created_at",
};

type Sortable = {
  status: string;
  priority: string;
  period_label: string | null;
  status_changed_at: string | null;
  steps_total: number;
  steps_done: number;
  clients: { tags?: string[] | null } | null;
  task_documents?: { received: boolean }[];
};

const STATUS_ORDER = ["not_started", "waiting_on_client", "in_progress", "ready_for_review", "filed", "not_applicable"];
const PRIORITY_ORDER = ["high", "normal", "low"];

/** What a task is sorted by; null (nothing to show) always goes last. */
export function taskSortKey(t: Sortable, column: TaskColumn, periodStart: (label: string) => string | null): number | string | null {
  switch (column) {
    case "status":
      return STATUS_ORDER.indexOf(t.status);
    case "priority":
      return PRIORITY_ORDER.indexOf(t.priority);
    case "period":
      return t.period_label ? periodStart(t.period_label) : null;
    case "stage":
      // Closed tasks show no days. Longer in the status = earlier change.
      return ["filed", "not_applicable"].includes(t.status) || !t.status_changed_at ? null : -Date.parse(t.status_changed_at);
    case "steps":
      return t.steps_total ? t.steps_done / t.steps_total : null;
    case "documents":
      return t.task_documents?.length ? t.task_documents.filter((d) => d.received).length / t.task_documents.length : null;
    case "tags":
      return t.clients?.tags?.length ? t.clients.tags.join(", ").toLowerCase() : null;
    default:
      return null;
  }
}

/** Sorts by a column the database cannot sort; equal tasks keep the order they came in (due date, title). */
export function sortTasks<T extends Sortable>(tasks: T[], sort: TaskSort, periodStart: (label: string) => string | null): T[] {
  const column = sortColumn(sort);
  const flip = isDescending(sort) ? -1 : 1;
  return tasks
    .map((t) => ({ t, k: taskSortKey(t, column, periodStart) }))
    .sort((a, b) => {
      if (a.k === null || b.k === null) return Number(a.k === null) - Number(b.k === null);
      return a.k < b.k ? -flip : a.k > b.k ? flip : 0;
    })
    .map((x) => x.t);
}
