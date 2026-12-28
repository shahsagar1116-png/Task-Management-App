// Task statuses and workflow (spec Section 7). The database enforces the same
// rules (0006_phase4_tasks.sql); these copies let the screens offer only the
// moves a person is allowed to make and explain why.

export const TASK_STATUSES = [
  "not_started",
  "waiting_on_client",
  "in_progress",
  "ready_for_review",
  "filed",
  "not_applicable",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  not_started: "Not started",
  waiting_on_client: "Waiting on client",
  in_progress: "In progress",
  ready_for_review: "Ready for review",
  filed: "Filed / Completed",
  not_applicable: "Not applicable",
};

/** Badge colours for each status. */
export const TASK_STATUS_STYLES: Record<TaskStatus, string> = {
  not_started: "bg-slate-100 text-slate-700 ring-slate-200",
  waiting_on_client: "bg-violet-50 text-violet-700 ring-violet-200",
  in_progress: "bg-sky-50 text-sky-700 ring-sky-200",
  ready_for_review: "bg-amber-50 text-amber-800 ring-amber-200",
  filed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  not_applicable: "bg-gray-50 text-gray-500 ring-gray-200",
};

export function isTaskStatus(v: unknown): v is TaskStatus {
  return typeof v === "string" && (TASK_STATUSES as readonly string[]).includes(v);
}

/** Statuses that close a task. */
export const CLOSED_STATUSES: TaskStatus[] = ["filed", "not_applicable"];
export const OPEN_STATUSES: TaskStatus[] = ["not_started", "waiting_on_client", "in_progress", "ready_for_review"];
export const isClosed = (s: TaskStatus) => CLOSED_STATUSES.includes(s);

/** Task fields that can be changed in place on the task page. */
export const EDITABLE_FIELDS = [
  "title",
  "assigned_to",
  "reviewer_id",
  "due_date",
  "priority",
  "next_follow_up_on",
  "acknowledgement_no",
  "completed_on",
  "remarks",
] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

export const PRIORITIES = ["low", "normal", "high"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { low: "Low", normal: "Normal", high: "High" };
export const isPriority = (v: unknown): v is Priority => typeof v === "string" && (PRIORITIES as readonly string[]).includes(v);

const STAFF_MOVES: [TaskStatus, TaskStatus][] = [
  ["not_started", "in_progress"],
  ["not_started", "waiting_on_client"],
  ["in_progress", "waiting_on_client"],
  ["waiting_on_client", "in_progress"],
  ["in_progress", "ready_for_review"],
  ["ready_for_review", "in_progress"],
];

/** Can someone with this role move a task from one status to another? */
export function canMove(from: TaskStatus, to: TaskStatus, isManager: boolean): boolean {
  if (from === to) return false;
  if (STAFF_MOVES.some(([a, b]) => a === from && b === to)) return true;
  if (!isManager) return false;
  // Filing: after review, or straight from In progress when they did the work.
  if ((from === "ready_for_review" || from === "in_progress") && to === "filed") return true;
  if (to === "not_applicable" && !isClosed(from)) return true;
  // Reopen a task closed by mistake.
  if (isClosed(from) && to === "in_progress") return true;
  return false;
}

/** The statuses a task can be moved to next, in workflow order. */
export function nextStatuses(from: TaskStatus, isManager: boolean): TaskStatus[] {
  return TASK_STATUSES.filter((to) => canMove(from, to, isManager));
}

// ---------- Due dates -------------------------------------------------------

const DAY = 86_400_000;
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return new Date(d.getTime() + n * DAY).toISOString().slice(0, 10);
}

/** Sunday of the week (Monday to Sunday) that holds this date. */
export function endOfWeek(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, dow === 0 ? 0 : 7 - dow);
}

/** Whole days from one date (YYYY-MM-DD) to another; negative when earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

/** "1 day", "6 days". */
export const dayCount = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** The date (YYYY-MM-DD, India time) of a timestamp. */
export function istDate(at: string): string {
  return new Date(new Date(at).getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/**
 * Days an open task may sit in one status before it counts as stuck. The
 * "Stuck" task filter and the dashboard's "Needs attention" list use these.
 */
export const STUCK_AFTER_DAYS: Record<"not_started" | "waiting_on_client" | "in_progress" | "ready_for_review", number> = {
  not_started: 7,
  waiting_on_client: 10,
  in_progress: 7,
  ready_for_review: 2,
};

/** Days in the current status, and whether that is too long (closed tasks are never stuck). */
export function stageAge(status: TaskStatus, changedAt: string | null, today: string): { days: number; stuck: boolean } | null {
  if (!changedAt) return null;
  const days = Math.max(0, daysBetween(istDate(changedAt), today));
  if (isClosed(status)) return { days, stuck: false };
  return { days, stuck: days >= STUCK_AFTER_DAYS[status as keyof typeof STUCK_AFTER_DAYS] };
}

export type DueTone = "overdue" | "soon" | null;

/**
 * Overdue (red) when today is past the due date and the task is still open;
 * due within 3 days (amber) otherwise (spec T6, Section 7).
 */
export function dueTone(due: string | null, status: TaskStatus, today: string): DueTone {
  if (!due || isClosed(status)) return null;
  if (due < today) return "overdue";
  if (due <= addDays(today, 3)) return "soon";
  return null;
}

/** "GSTR-3B – Nov-2026": the compliance name without the bracket note, then the period. */
export function taskTitle(complianceName: string, periodLabel: string): string {
  const name = complianceName.replace(/\s*\(.*?\)\s*/g, " ").trim();
  return `${name} – ${periodLabel}`;
}

/** Turns a database error into a sentence for the screen. */
/** Statuses in which the reviewer may change the task; before that they can only look and comment (can_work_on_task in 0021). */
export const REVIEWER_STATUSES: readonly TaskStatus[] = ["ready_for_review", "filed", "not_applicable"];

export function taskDbError(message: string): string {
  if (/tasks_client_compliance_period(_gstin)?_uniq|duplicate key/i.test(message))
    return "This client already has a task for this compliance and period (and GSTIN).";
  if (/is not one of this client's GSTINs/.test(message)) return "That GSTIN is not one of this client's GSTINs.";
  const m = /cannot move from (\w+) to (\w+)/.exec(message);
  if (m && isTaskStatus(m[1]) && isTaskStatus(m[2]))
    return `A task cannot move from “${TASK_STATUS_LABELS[m[1]]}” to “${TASK_STATUS_LABELS[m[2]]}”.`;
  if (/row-level security/i.test(message)) return "You are not allowed to make this change.";
  return message;
}
