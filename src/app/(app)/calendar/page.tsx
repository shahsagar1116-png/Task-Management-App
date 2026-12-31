import Link from "next/link";
import { can, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { todayIst } from "@/lib/compliance";
import { formatDate } from "@/lib/format";
import { addDays, type Priority, type TaskStatus } from "@/lib/tasks";
import {
  CALENDAR_TONE_DOTS,
  CALENDAR_TONE_LABELS,
  CALENDAR_TONE_STYLES,
  addMonths,
  calendarTone,
  groupByDay,
  monthTitle,
  monthWeeks,
  parseDay,
  shortDay,
  weekDays,
  type CalendarTone,
} from "@/lib/calendar";
import { holidayOn, type Holiday } from "@/lib/holidays";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { userOptions } from "../tasks/query";
import { PriorityBadge } from "../tasks/ui";
import { StaffPicker } from "./staff-picker";

export const metadata = { title: "Calendar" };

type CalTask = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  due_date: string | null;
  assigned_to: string | null;
  clients: { name: string } | null;
};

/** A day this busy is shaded as a crunch day. */
const BUSY_DAY = 5;
/** Tasks shown inside a month cell before "+N more". */
const CELL_LIMIT = 3;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Holidays are striped: a pattern, so they do not mix with the task colours. */
const HOLIDAY_STRIPES =
  "bg-[repeating-linear-gradient(135deg,var(--color-rose-50)_0_6px,var(--color-white)_6px_12px)]";
const UUID = /^[0-9a-f-]{36}$/i;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const today = todayIst();
  const params = await searchParams;
  const day = parseDay(one(params.d), today);
  const weeks = monthWeeks(day);
  const from = weeks[0]![0]!;
  const to = weeks[weeks.length - 1]![6]!;
  const staffParam = one(params.staff);

  // The login check, the people list and the tasks all start together.
  const supabase = await createClient();
  const fetchTasks = (staff: string) =>
    fetchAll<CalTask>(() => {
      let q = supabase
        .from("tasks")
        .select("id, title, status, priority, due_date, assigned_to, clients(name)")
        .eq("is_deleted", false)
        .gte("due_date", from)
        .lte("due_date", to);
      if (staff === "none") q = q.is("assigned_to", null);
      else if (staff) q = q.eq("assigned_to", staff);
      return q.order("due_date").order("title").order("id").returns<CalTask[]>();
    }, 5000);
  const guess = staffParam === "none" || UUID.test(staffParam) ? staffParam : "";
  const [session, users, first, holidays] = await Promise.all([
    requireSession(),
    userOptions(),
    fetchTasks(guess),
    supabase
      .from("firm_holidays")
      .select("id, day, name")
      .eq("is_deleted", false)
      .gte("day", from)
      .lte("day", to)
      .returns<Holiday[]>(),
  ]);
  const holidayNames = new Map((holidays.data ?? []).map((h) => [h.day, h.name]));
  // Without "See all tasks" the database returns the person's own tasks and the
  // ones they review; the calendar shows their own. The first fetch covers that
  // unless the address named someone else.
  const ownOnly = !can(session, "tasks_all");
  const { data, error } = !ownOnly || !guess ? first : await fetchTasks(session.user.id);

  const seesAll = can(session, "tasks_all");
  const staff = seesAll && (staffParam === "none" || UUID.test(staffParam)) ? staffParam : "";
  const tasks = ownOnly ? data.filter((t) => t.assigned_to === session.user.id) : data;
  const byDay = groupByDay(tasks, today);
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const showPerson = seesAll && !staff;

  const url = (d: string) => {
    const p = new URLSearchParams({ d });
    if (staff) p.set("staff", staff);
    return `/calendar?${p}`;
  };

  // Numbers for the month on screen (not the days around it).
  const month = day.slice(0, 7);
  const inMonth = tasks.filter((t) => t.due_date?.startsWith(month));
  const tones = inMonth.map((t) => calendarTone(t.status, t.due_date!, today));
  const stats = [
    { label: "Total", value: inMonth.filter((t) => t.status !== "not_applicable").length, cls: "text-slate-900" },
    { label: "Overdue", value: tones.filter((t) => t === "overdue").length, cls: "text-red-600" },
    { label: "In review", value: tones.filter((t) => t === "ready_for_review").length, cls: "text-amber-600" },
    { label: "Filed", value: tones.filter((t) => t === "filed").length, cls: "text-emerald-600" },
  ];

  const week = weekDays(day);
  const selected = byDay.get(day) ?? [];
  const selectedHoliday = holidayOn(day, holidayNames);
  const legend: CalendarTone[] = ["overdue", "not_started", "waiting_on_client", "in_progress", "ready_for_review", "filed"];
  const whose = !seesAll
    ? "Your tasks"
    : staff === "none"
      ? "Tasks with no one assigned"
      : staff
        ? `${userName.get(staff) ?? "This person"}'s tasks`
        : "Everyone's tasks";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Calendar</h1>
          <p className="text-sm text-muted-foreground">{whose}, on their due dates</p>
        </div>
        {seesAll && (
          <div className="ml-auto">
            <StaffPicker value={staff} day={day} me={session.user.id} users={users} />
          </div>
        )}
      </div>

      {error && <Alert tone="error">Could not load tasks: {error.message}</Alert>}
      {holidays.error && <Alert tone="error">Could not load holidays: {holidays.error.message}</Alert>}

      {/* Month numbers */}
      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        {stats.map((s) => (
          <Card key={s.label} className="px-3 py-2.5 sm:px-4 sm:py-3">
            <p className={cn("text-lg font-semibold tabular-nums sm:text-2xl", s.cls)}>{s.value}</p>
            <p className="truncate text-[0.7rem] text-muted-foreground sm:text-xs">{s.label}</p>
          </Card>
        ))}
      </div>

      <Legend tones={legend} />

      {/* ---------- Desktop and tablet: month grid ---------- */}
      <Card className="hidden overflow-hidden sm:block">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <h2 className="text-lg font-semibold">{monthTitle(day)}</h2>
          <div className="ml-auto flex items-center gap-1.5">
            <Link href={url(addMonths(day, -1))} className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Previous month">
              ‹ <span className="hidden md:inline">Previous</span>
            </Link>
            <Link href={url(today)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Today
            </Link>
            <Link href={url(addMonths(day, 1))} className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Next month">
              <span className="hidden md:inline">Next</span> ›
            </Link>
          </div>
        </div>
        <div className="grid grid-cols-7 border-b bg-slate-50/80 text-xs font-medium uppercase tracking-wide text-slate-500">
          {WEEKDAYS.map((w) => (
            <div key={w} className="px-2 py-2 text-center">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {weeks.flat().map((d, i) => {
            const list = byDay.get(d) ?? [];
            const other = !d.startsWith(month);
            const busy = list.length >= BUSY_DAY;
            const isToday = d === today;
            const isSel = d === day;
            const holiday = holidayOn(d, holidayNames);
            return (
              <div
                key={d}
                className={cn(
                  "group relative flex min-h-[7.5rem] flex-col gap-1 border-b border-r p-1.5 lg:min-h-[8.5rem]",
                  i % 7 === 6 && "border-r-0",
                  holiday ? HOLIDAY_STRIPES : other ? "bg-slate-50/60" : "bg-white",
                  isSel && "ring-2 ring-inset ring-indigo-500",
                )}
              >
                {/* The whole cell opens the day; the task chips sit on top of it. */}
                <Link href={url(d)} scroll={false} className="absolute inset-0 hover:bg-indigo-50/40" aria-label={`Tasks due ${formatDate(d)}${holiday ? ` (holiday: ${holiday})` : ""}`} />
                <div className="pointer-events-none relative flex items-start justify-between gap-1">
                  <span
                    className={cn(
                      "flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold",
                      isToday ? "bg-indigo-600 text-white" : holiday ? (other ? "text-rose-300" : "text-rose-600") : other ? "text-slate-400" : "text-slate-700",
                    )}
                  >
                    {Number(d.slice(8))}
                  </span>
                  {/* Sundays need no name: the column says it. */}
                  {holiday && holidayNames.has(d) && (
                    <span className={cn("mt-1 min-w-0 flex-1 break-words text-[0.7rem] font-semibold leading-tight text-rose-700", other && "opacity-60")}>
                      {holiday}
                    </span>
                  )}
                  {list.length > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-[0.65rem] font-semibold tabular-nums",
                        busy ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-500",
                      )}
                      title={busy ? "Busy day" : undefined}
                    >
                      {list.length}
                    </span>
                  )}
                </div>
                {list.slice(0, CELL_LIMIT).map((t) => {
                  const tone = calendarTone(t.status, d, today);
                  return (
                    <Link
                      key={t.id}
                      href={`/tasks/${t.id}`}
                      title={`${t.title} · ${t.clients?.name ?? ""} · ${CALENDAR_TONE_LABELS[tone]}${t.assigned_to && showPerson ? ` · ${userName.get(t.assigned_to) ?? ""}` : ""}`}
                      className={cn(
                        "relative truncate rounded-md px-1.5 py-0.5 text-[0.7rem] font-medium leading-tight ring-1 ring-inset transition hover:brightness-95",
                        CALENDAR_TONE_STYLES[tone],
                        other && "opacity-60",
                      )}
                    >
                      {chipText(t)}
                    </Link>
                  );
                })}
                {list.length > CELL_LIMIT && (
                  <Link href={url(d)} scroll={false} className="relative px-1 text-[0.7rem] font-medium text-indigo-600 hover:underline">
                    +{list.length - CELL_LIMIT} more
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Desktop: the chosen day in full */}
      <Card className="hidden sm:block" id="day">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <h2 className="font-semibold">
            Due on {shortDay(day)} {day === today && <span className="ml-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">Today</span>}
            {selectedHoliday && <HolidayBadge name={selectedHoliday} />}
          </h2>
          <span className="ml-auto text-sm text-muted-foreground">
            {selected.length === 0 ? "Nothing due" : `${selected.length} task${selected.length === 1 ? "" : "s"}`}
          </span>
        </div>
        {selected.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">No tasks due on this day. Click another day in the calendar.</p>
        ) : (
          <ul className="divide-y">
            {selected.map((t) => (
              <TaskLine key={t.id} t={t} today={today} person={showPerson ? (t.assigned_to ? (userName.get(t.assigned_to) ?? "") : "Not assigned") : null} />
            ))}
          </ul>
        )}
      </Card>

      {/* ---------- Phones: one week at a time ---------- */}
      <div className="flex flex-col gap-3 sm:hidden">
        <div className="flex items-center gap-2">
          <Link href={url(addDays(day, -7))} className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Previous week">
            ‹
          </Link>
          <p className="flex-1 text-center text-sm font-semibold">{weekTitle(week)}</p>
          <Link href={url(addDays(day, 7))} className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Next week">
            ›
          </Link>
          <Link href={url(today)} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Today
          </Link>
        </div>
        {week.map((d) => {
          const list = byDay.get(d) ?? [];
          const isToday = d === today;
          const holiday = holidayOn(d, holidayNames);
          return (
            <Card key={d} className={cn("overflow-hidden", isToday && "ring-2 ring-indigo-500")}>
              <div className={cn("flex items-center gap-2 px-4 py-2.5", list.length > 0 && "border-b", holiday ? HOLIDAY_STRIPES : isToday ? "bg-indigo-50/70" : "bg-slate-50/70")}>
                <span className={cn("shrink-0 text-sm font-semibold", holiday ? "text-rose-600" : isToday ? "text-indigo-700" : "text-slate-800")}>{shortDay(d)}</span>
                {isToday && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[0.65rem] font-semibold text-white">Today</span>}
                {holiday && <HolidayBadge name={holiday} />}
                <span className={cn("ml-auto shrink-0 text-xs", list.length >= BUSY_DAY ? "font-semibold text-slate-900" : "text-muted-foreground")}>
                  {list.length === 0 ? "Nothing due" : `${list.length} task${list.length === 1 ? "" : "s"}`}
                </span>
              </div>
              {list.length > 0 && (
                <ul className="divide-y">
                  {list.map((t) => (
                    <TaskLine key={t.id} t={t} today={today} person={showPerson ? (t.assigned_to ? (userName.get(t.assigned_to) ?? "") : "Not assigned") : null} />
                  ))}
                </ul>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/** "Shah Traders · GSTR-3B": the client first (the work is often the same all day), short enough for a cell. */
function chipText(t: CalTask) {
  const work = t.title.split(" – ")[0] ?? t.title;
  return t.clients?.name ? `${t.clients.name} · ${work}` : t.title;
}

/** "7 – 13 Dec 2026" or "28 Dec – 3 Jan 2027" */
function weekTitle(week: string[]) {
  const a = week[0]!;
  const b = week[6]!;
  const f = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });
  const sameMonth = a.slice(0, 7) === b.slice(0, 7);
  return `${f(a, sameMonth ? { day: "numeric" } : { day: "numeric", month: "short" })} – ${f(b, { day: "numeric", month: "short", year: "numeric" })}`;
}

function Legend({ tones }: { tones: CalendarTone[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
      {tones.map((t) => (
        <span key={t} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn("h-2.5 w-2.5 rounded-full", CALENDAR_TONE_DOTS[t])} />
          {CALENDAR_TONE_LABELS[t]}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className={cn("h-3 w-4 rounded-sm ring-1 ring-inset ring-rose-300", HOLIDAY_STRIPES)} />
        Holiday
      </span>
    </div>
  );
}

/** "Holiday: Republic Day", or just "Holiday" on a Sunday (the date already says Sun). */
function HolidayBadge({ name }: { name: string }) {
  return (
    <span className="ml-1 inline-block rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
      {name === "Sunday" ? "Holiday" : `Holiday: ${name}`}
    </span>
  );
}

function TaskLine({ t, today, person }: { t: CalTask; today: string; person: string | null }) {
  const tone = calendarTone(t.status, t.due_date!, today);
  return (
    <li>
      <Link href={`/tasks/${t.id}`} className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-slate-50 active:bg-slate-100">
        <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", CALENDAR_TONE_DOTS[tone])} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className={cn("truncate text-sm font-medium", tone === "filed" && "text-slate-500")}>{t.title}</span>
            <PriorityBadge priority={t.priority} />
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {t.clients?.name ?? "No client"}
            {person !== null && <span className="md:hidden"> · {person}</span>}
          </span>
        </span>
        {person !== null && (
          <span className="hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground md:flex">
            {person !== "Not assigned" && <Avatar name={person} size="xs" />}
            {person}
          </span>
        )}
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[0.7rem] font-medium ring-1 ring-inset", CALENDAR_TONE_STYLES[tone])}>
          {CALENDAR_TONE_LABELS[tone]}
        </span>
      </Link>
    </li>
  );
}
