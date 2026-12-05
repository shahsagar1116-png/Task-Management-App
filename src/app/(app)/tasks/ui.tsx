import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PRIORITY_LABELS, TASK_STATUS_LABELS, TASK_STATUS_STYLES, dueTone, type Priority, type TaskStatus } from "@/lib/tasks";

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className={cn("inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium", TASK_STATUS_STYLES[status])}>
      {TASK_STATUS_LABELS[status]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  if (priority === "normal") return null;
  return (
    <span
      className={cn(
        "inline-block rounded px-1.5 py-0.5 text-xs",
        priority === "high" ? "bg-red-100 text-red-800" : "bg-slate-100 text-slate-600",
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
        tone === "overdue" && "rounded bg-red-100 px-1.5 py-0.5 font-medium text-red-700",
        tone === "soon" && "rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800",
      )}
      title={tone === "overdue" ? "Overdue" : tone === "soon" ? "Due within 3 days" : undefined}
    >
      {formatDate(due)}
      {tone === "overdue" && " · Overdue"}
    </span>
  );
}

export const textareaClass =
  "flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
