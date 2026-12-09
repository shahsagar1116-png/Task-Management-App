import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PRIORITY_LABELS, TASK_STATUS_LABELS, TASK_STATUS_STYLES, dueTone, type Priority, type TaskStatus } from "@/lib/tasks";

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
      {tone === "overdue" && " · Overdue"}
    </span>
  );
}

export const textareaClass =
  "flex min-h-[80px] w-full rounded-lg border border-input bg-background px-3 py-2 text-base sm:text-sm shadow-[0_1px_2px_rgba(16,24,40,0.04)] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15";
