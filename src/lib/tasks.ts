// Task statuses (spec Section 7). Phase 4 builds the full workflow on these.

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

/** Statuses that close a task. */
export const CLOSED_STATUSES: TaskStatus[] = ["filed", "not_applicable"];
