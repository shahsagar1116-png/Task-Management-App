import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { stepsText } from "@/lib/steps";
import {
  PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUS_STYLES,
  dayCount,
  daysBetween,
  dueTone,
  isClosed,
  type Priority,
  type TaskStatus,
} from "@/lib/tasks";

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", TASK_STATUS_STYLES[status])}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {TASK_STATUS_LABELS[status]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  if (priority === "normal") return null;
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2 py-0.5 text-xs font-medium",
        priority === "high" ? "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200" : "bg-slate-50 text-slate-600 ring-1 ring-inset ring-slate-200",
      )}
    >
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

/** Due date in red when overdue and amber when due within 3 days (spec T6). */
export function DueDate({ due, status, today }: { due: string | null; status: TaskStatus; today: string }) {
  const tone = dueTone(due, status, today);
  if (!due) return <span className="text-muted-foreground">—</span>;
  return (
    <span
      className={cn(
        "whitespace-nowrap",
        tone === "overdue" && "rounded-lg bg-red-50 px-1.5 py-0.5 font-medium text-red-700 ring-1 ring-inset ring-red-200",
        tone === "soon" && "rounded-lg bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800 ring-1 ring-inset ring-amber-200",
      )}
      title={tone === "overdue" ? "Overdue" : tone === "soon" ? "Due within 3 days" : undefined}
    >
      {formatDate(due)}
      {tone === "overdue" && ` · ${dayCount(daysBetween(due, today))} late`}
    </span>
  );
}

/** "6 days in this stage", in red when the task looks stuck. Nothing for closed tasks. */
export function StageAge({
  stage,
  status,
  long,
}: {
  stage: { days: number; stuck: boolean } | null;
  status: TaskStatus;
  long?: boolean;
}) {
  if (!stage || isClosed(status)) return null;
  if (!long && stage.days === 0) return null;
  const text = stage.days === 0 ? "Moved to this stage today" : `${dayCount(stage.days)} ${long ? "in this stage" : "here"}`;
  return (
    <span
      className={cn("whitespace-nowrap text-xs", stage.stuck ? "font-medium text-rose-600" : "text-muted-foreground")}
      title={stage.stuck ? "No movement for a while" : "Time in this status"}
    >
      {stage.stuck && "⚠ "}
      {text}
    </span>
  );
}

/** "2 of 4 done" with a small bar. Nothing for a task without work steps. */
export function StepsProgress({ total, done, className }: { total: number; done: number; className?: string }) {
  const text = stepsText(total, done);
  if (!text) return null;
  const all = done >= total;
  return (
    <span
      className={cn("flex items-center gap-1.5 whitespace-nowrap text-xs", all ? "font-medium text-emerald-700" : "text-muted-foreground", className)}
      title="Work steps of this task"
    >
      <span aria-hidden className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-slate-200">
        <span className={cn("block h-full rounded-full", all ? "bg-emerald-500" : "bg-indigo-500")} style={{ width: `${(done / total) * 100}%` }} />
      </span>
      {text}
    </span>
  );
}

export const textareaClass =
  "flex min-h-[80px] w-full rounded-lg border border-input bg-background px-3 py-2 text-base sm:text-sm shadow-[0_1px_2px_rgba(16,24,40,0.04)] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15";

const STEPS = ["Not started", "In progress", "Ready for review", "Filed"] as const;

/** Picture of where the task is in its journey to filing (display only). */
export function TaskProgress({ status }: { status: TaskStatus }) {
  if (status === "not_applicable") {
    return (
      <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-inset ring-slate-200">
        Marked not applicable for this period.
      </p>
    );
  }
  const at =
    status === "not_started" ? 0 : status === "in_progress" || status === "waiting_on_client" ? 1 : status === "ready_for_review" ? 2 : 3;
  return (
    <ol className="flex items-center gap-0" aria-label="Progress">
      {STEPS.map((label, i) => {
        const done = i < at || (i === 3 && at === 3);
        const current = i === at && at !== 3;
        const shown = i === 1 && status === "waiting_on_client" ? "Waiting on client" : label;
        return (
          <li key={label} className={cn("flex min-w-0 items-center", i < STEPS.length - 1 && "flex-1")}>
            <span className="flex min-w-0 flex-col items-center gap-1.5 sm:flex-row sm:gap-2">
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  done && "bg-emerald-500 text-white shadow-sm shadow-emerald-500/30",
                  current &&
                    (status === "waiting_on_client"
                      ? "bg-violet-600 text-white ring-4 ring-violet-100"
                      : "bg-indigo-600 text-white ring-4 ring-indigo-100"),
                  !done && !current && "bg-white text-slate-400 ring-1 ring-inset ring-slate-200",
                )}
              >
                {done ? "✓" : i + 1}
              </span>
              <span
                className={cn(
                  "truncate text-center text-[0.7rem] font-medium sm:text-xs",
                  current ? "text-slate-900" : done ? "text-emerald-700" : "text-slate-400",
                )}
              >
                {shown}
              </span>
            </span>
            {i < STEPS.length - 1 && (
              <span className={cn("mx-2 h-0.5 min-w-3 flex-1 rounded-full", i < at ? "bg-emerald-400" : "bg-slate-200")} />
            )}
          </li>
        );
      })}
    </ol>
  );
}
