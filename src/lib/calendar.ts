// Task calendar: which days a month or week shows, and the colour of each task.
// Dates are plain "YYYY-MM-DD" strings (India dates), like tasks.due_date.

// Type-only import so the unit tests can load this file on its own.
import type { TaskStatus } from "@/lib/tasks";

const DAY = 86_400_000;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const isClosed = (s: TaskStatus) => s === "filed" || s === "not_applicable";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** A valid date from the address, or the fallback (today). */
export function parseDay(raw: string | undefined, fallback: string): string {
  if (!raw || !ISO.test(raw)) return fallback;
  const d = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === raw ? raw : fallback;
}

/** Monday of the week (Monday to Sunday) that holds this date. */
export function startOfWeek(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}

/** The seven days, Monday first, of the week that holds this date. */
export function weekDays(iso: string): string[] {
  const start = startOfWeek(iso);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** First day of the month that holds this date. */
export const monthStart = (iso: string) => `${iso.slice(0, 8)}01`;

/** Same day in another month (clamped to that month's last day). */
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** The month as whole weeks (Monday to Sunday), including the days around it. */
export function monthWeeks(iso: string): string[][] {
  const first = monthStart(iso);
  const nextFirst = monthStart(addMonths(first, 1));
  const weeks: string[][] = [];
  for (let day = startOfWeek(first); day < nextFirst; day = addDays(day, 7)) weeks.push(weekDays(day));
  return weeks;
}

/** "December 2026" */
export function monthTitle(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** "Fri, 11 Dec" */
export function shortDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** What a task looks like on the calendar: overdue beats its status. */
export type CalendarTone = "overdue" | TaskStatus;

export function calendarTone(status: TaskStatus, due: string, today: string): CalendarTone {
  return !isClosed(status) && due < today ? "overdue" : status;
}

export const CALENDAR_TONE_LABELS: Record<CalendarTone, string> = {
  overdue: "Overdue",
  not_started: "Not started",
  waiting_on_client: "Waiting on client",
  in_progress: "In progress",
  ready_for_review: "In review",
  filed: "Filed",
  not_applicable: "Not applicable",
};

/** Chip colours (same family as the status badges). */
export const CALENDAR_TONE_STYLES: Record<CalendarTone, string> = {
  overdue: "bg-red-50 text-red-700 ring-red-200",
  not_started: "bg-slate-100 text-slate-700 ring-slate-200",
  waiting_on_client: "bg-violet-50 text-violet-700 ring-violet-200",
  in_progress: "bg-sky-50 text-sky-700 ring-sky-200",
  ready_for_review: "bg-amber-50 text-amber-800 ring-amber-200",
  filed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  not_applicable: "bg-gray-50 text-gray-400 ring-gray-200",
};

/** Small dot colour for each tone (legend and phone list). */
export const CALENDAR_TONE_DOTS: Record<CalendarTone, string> = {
  overdue: "bg-red-500",
  not_started: "bg-slate-400",
  waiting_on_client: "bg-violet-500",
  in_progress: "bg-sky-500",
  ready_for_review: "bg-amber-500",
  filed: "bg-emerald-500",
  not_applicable: "bg-gray-300",
};

/** Order in which tasks are listed within one day: the urgent ones first. */
export const TONE_ORDER: CalendarTone[] = [
  "overdue",
  "not_started",
  "waiting_on_client",
  "in_progress",
  "ready_for_review",
  "filed",
  "not_applicable",
];

/** Tasks grouped by due date, each day sorted with the most urgent first. */
export function groupByDay<T extends { due_date: string | null; status: TaskStatus; title: string }>(
  tasks: T[],
  today: string,
): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const t of tasks) {
    if (!t.due_date) continue;
    const list = out.get(t.due_date) ?? [];
    list.push(t);
    out.set(t.due_date, list);
  }
  const rank = (t: T) => TONE_ORDER.indexOf(calendarTone(t.status, t.due_date!, today));
  for (const list of out.values()) list.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
  return out;
}
