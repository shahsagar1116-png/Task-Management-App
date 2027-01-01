import { TableScroll } from "@/components/ui/table-scroll";
import Form from "next/form";
import { gstinName, type GstinInfo } from "@/lib/gst";
import Link from "next/link";
import { can, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS } from "@/lib/roles";
import { fyLabel, fyStartYear, periodsForFy, todayIst } from "@/lib/compliance";
import { EMPTY_SUMMARY, GRID_LABELS, LOAD_LABELS, buildCapacity, buildGrid, type CapacityTask, type DashboardSummary, type LoadLevel, type GridClient, type GridTask } from "@/lib/dashboard";
import { TASK_STATUSES, TASK_STATUS_LABELS, TASK_STATUS_STYLES, endOfWeek, stageAge, type TaskStatus } from "@/lib/tasks";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { stuckCutoffs } from "../tasks/query";
import { StageAge, StatusBadge } from "../tasks/ui";
import { Avatar } from "@/components/ui/avatar";
import type { FirmTag } from "../clients/query";
import type { ComplianceType } from "@/lib/compliance";
import type { Role } from "@/lib/roles";
import { cleanTag } from "@/lib/clients";
import { IconAlert, IconArrowRight, IconCheckCircle, IconClock, IconEye, IconHourglass } from "@/components/ui/icons";

export const metadata = { title: "Dashboard" };



type FollowUpRow = {
  id: string;
  title: string;
  next_follow_up_on: string;
  assigned_to: string | null;
  clients: { name: string } | null;
};
type AttentionRow = {
  id: string;
  title: string;
  status: TaskStatus;
  status_changed_at: string | null;
  assigned_to: string | null;
  reviewer_id: string | null;
  clients: { name: string } | null;
};
type GridClientCols = { name: string; client_code: string | null; gstins: string[]; gstin_info: GstinInfo; tags: string[] };
type GridTaskRow = GridTask & { gstin: string | null; clients: GridClientCols | null };
type DashboardData = {
  summary: DashboardSummary;
  ct: string | null;
  users: { id: string; name: string; role: Role; active: boolean }[];
  types: ComplianceType[];
  tags: FirmTag[];
  follow_ups: FollowUpRow[];
  stuck: { count: number; rows: AttentionRow[] };
  review: { count: number; rows: AttentionRow[] };
  capacity: CapacityTask[] | null;
  grid_tasks: GridTaskRow[];
  grid_mappings: MappingRow[];
};
type MappingRow = { client_id: string; gstins: string[]; clients: (GridClientCols & { active: boolean; is_deleted: boolean }) | null };

/** Grid row of a client; a client with more than one GSTIN gets a row per GSTIN. */
function gridClient(id: string, c: GridClientCols | null, gstin: string | null): GridClient {
  const multi = !!gstin && (c?.gstins.length ?? 0) > 1;
  return {
    id,
    name: c?.name ?? "",
    code: c?.client_code ?? null,
    gstin: multi ? gstin : null,
    gstinLabel: multi ? gstinName(gstin!, c?.gstin_info) : null,
  };
}

const LOAD_STYLES: Record<LoadLevel, string> = {
  free: "bg-slate-100 text-slate-600 ring-slate-200",
  room: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  balanced: "bg-sky-50 text-sky-700 ring-sky-200",
  heavy: "bg-rose-50 text-rose-700 ring-rose-200",
};
const CAPACITY_COLUMNS: { key: "not_started" | "in_progress" | "waiting_on_client" | "ready_for_review"; label: string }[] = [
  { key: "not_started", label: "Not started" },
  { key: "in_progress", label: "In progress" },
  { key: "waiting_on_client", label: "Waiting on client" },
  { key: "ready_for_review", label: "Ready for review" },
];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const today = todayIst();
  const supabase = await createClient();
  const params = await searchParams;

  // The grid's year (this financial year unless chosen) and its periods for
  // each kind of compliance, so the database can pick the right ones.
  const thisFy = fyStartYear(today);
  const fyChoices = [thisFy - 1, thisFy, thisFy + 1];
  const fyParam = Number.parseInt(one(params.fy), 10);
  const fy = fyChoices.includes(fyParam) ? fyParam : thisFy;
  const labels = (f: Parameters<typeof periodsForFy>[0], a?: "FY" | "AY") => periodsForFy(f, fy, a).map((p) => p.label);
  const ctParam = one(params.ct);

  // Two requests, side by side: the login check and everything the dashboard
  // shows (dashboard_data in 0019_page_data.sql). Row Level Security limits
  // what staff get back.
  const [session, res] = await Promise.all([
    requireSession(),
    supabase.rpc("dashboard_data", {
      p_today: today,
      p_ct: /^[0-9a-f-]{36}$/i.test(ctParam) ? ctParam : null,
      p_periods: {
        monthly: labels("monthly"),
        quarterly: labels("quarterly"),
        "half-yearly": labels("half-yearly"),
        FY: labels("annual", "FY"),
        AY: labels("annual", "AY"),
      },
      p_stuck: stuckCutoffs(today),
    }),
  ]);
  const data = (res.data as DashboardData | null) ?? null;
  const { user } = session;
  const isManager = can(session, "tasks_all");
  const summary: DashboardSummary = data?.summary ?? EMPTY_SUMMARY;
  const users = data?.users ?? [];
  const types = data?.types ?? [];
  const tags = data?.tags ?? [];
  const userName = new Map(users.map((u) => [u.id, u.name]));

  // Compliance-wise grid (D2): GSTR-3B for this financial year unless chosen
  // (the database picked it by the same rule).
  const gridTypes = types.filter((t) => t.frequency !== "one-time");
  const ct = gridTypes.find((t) => t.id === data?.ct) ?? null;
  // Grid for the clients with one tag only (e.g. "Family returns").
  const gridTag = cleanTag(one(params.tag));
  const tagged = (c: { tags?: string[] } | null) => !gridTag || !!c?.tags?.includes(gridTag);

  let grid: ReturnType<typeof buildGrid> | null = null;
  if (ct && data) {
    const periods = periodsForFy(ct.frequency, fy, ct.annual_label).map((p) => p.label);
    // Staff see only their own tasks, so their grid lists only those clients.
    const clients: GridClient[] = data.grid_mappings
      .filter((m) => m.clients && m.clients.active && !m.clients.is_deleted && tagged(m.clients))
      .flatMap((m) =>
        m.clients!.gstins.length > 1 && m.gstins.length
          ? m.gstins.map((g) => gridClient(m.client_id, m.clients, g))
          : [gridClient(m.client_id, m.clients, null)],
      );
    grid = buildGrid({
      periods,
      clients,
      tasks: data.grid_tasks.filter((t) => tagged(t.clients)).map((t) => ({ ...t, client: gridClient(t.client_id, t.clients, t.gstin) })),
      today,
    });
  }

  const counts: { label: string; value: number; href: string; icon: React.ReactNode; tile: string; tone?: string }[] = [
    { label: "Overdue", value: summary.overdue, href: "/tasks?due=overdue", icon: <IconAlert />, tile: "bg-rose-50 text-rose-600 ring-rose-100", tone: "text-rose-600" },
    { label: "Due this week", value: summary.due_this_week, href: "/tasks?due=week", icon: <IconClock />, tile: "bg-amber-50 text-amber-600 ring-amber-100" },
    { label: "Waiting on client", value: summary.waiting_on_client, href: "/tasks?status=waiting_on_client", icon: <IconHourglass />, tile: "bg-violet-50 text-violet-600 ring-violet-100" },
    { label: "Ready for review", value: summary.ready_for_review, href: "/tasks?status=ready_for_review", icon: <IconEye />, tile: "bg-sky-50 text-sky-600 ring-sky-100" },
    { label: "Completed this month", value: summary.completed_this_month, href: "/tasks?due=done", icon: <IconCheckCircle />, tile: "bg-emerald-50 text-emerald-600 ring-emerald-100" },
  ];
  // Greeting by the time of day in India.
  const hourIst = (new Date().getUTCHours() + 5 + (new Date().getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;
  const greeting = hourIst < 12 ? "Good morning" : hourIst < 17 ? "Good afternoon" : "Good evening";
  const firstName = user.name.split(/\s+/)[0] ?? user.name;

  const workload = summary.workload.map((w) => ({
    ...w,
    name: w.user_id ? (userName.get(w.user_id) ?? "Unknown") : "Not assigned",
    href: `/tasks?staff=${w.user_id ?? "none"}`,
  }));
  const capacity = data?.capacity ? buildCapacity({ users, tasks: data.capacity, today, weekEnd: endOfWeek(today) }) : null;
  const overloaded = capacity?.rows.filter((r) => r.level === "heavy").length ?? 0;
  const followUps = data?.follow_ups ?? [];
  const canReview = can(session, "tasks_close");
  const stuck = data?.stuck.rows ?? [];
  const toReview = canReview ? (data?.review.rows ?? []) : [];
  const stuckCount = data?.stuck.count;
  const reviewCount = data?.review.count;
  const attention = (rows: AttentionRow[], reviewList = false) => (
    <ul className="divide-y text-sm">
      {rows.map((t) => {
        const person = t.assigned_to;
        return (
          <li key={t.id} className="flex items-center gap-3 py-2.5">
            <Avatar name={t.clients?.name ?? t.title} square />
            <div className="min-w-0 flex-1">
              <Link href={`/tasks/${t.id}`} className="font-medium hover:underline">
                {t.title}
              </Link>
              <div className="truncate text-xs text-muted-foreground">
                {t.clients?.name ?? ""}
                {isManager || reviewList ? ` · ${person ? (userName.get(person) ?? "") : "Not assigned"}` : ""}
              </div>
            </div>
            <span className="flex shrink-0 flex-col items-end gap-1">
              {!reviewList && <StatusBadge status={t.status} />}
              <StageAge stage={stageAge(t.status, t.status_changed_at, today)} status={t.status} />
            </span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Welcome banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand to-brand-dark px-6 py-7 text-white shadow-[0_20px_50px_-20px_rgba(10,77,95,0.6)] sm:px-8 sm:py-8">
        <div aria-hidden className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="absolute -bottom-24 right-40 h-56 w-56 rounded-full bg-brand-green/20 blur-3xl" />
        <svg aria-hidden className="absolute right-0 top-0 h-full w-1/2 opacity-[0.07]" viewBox="0 0 200 100" preserveAspectRatio="none">
          <defs>
            <pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="1" fill="white" />
            </pattern>
          </defs>
          <rect width="200" height="100" fill="url(#dots)" />
        </svg>
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-indigo-100">{greeting},</p>
            <h1 className="mt-0.5 text-3xl font-semibold tracking-tight sm:text-[2.1rem]">{firstName}</h1>
            <p className="mt-2 max-w-xl text-sm text-indigo-100/90">
              {isManager ? "Firm summary" : "Your workload"} as on {formatDate(today)}.{" "}
              {summary.overdue > 0 ? (
                <>
                  <span className="font-semibold text-white">{summary.overdue} overdue</span> and{" "}
                </>
              ) : null}
              <span className="font-semibold text-white">{summary.due_this_week} due this week</span>. Click any number to see
              the tasks behind it.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/tasks"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-50"
            >
              {isManager ? "Open tasks" : "My tasks"} <IconArrowRight width={16} height={16} />
            </Link>
            <Link
              href="/tasks/new"
              className="inline-flex h-10 items-center rounded-xl bg-white/15 px-4 text-sm font-semibold text-white ring-1 ring-inset ring-white/25 backdrop-blur transition hover:bg-white/25"
            >
              New task
            </Link>
          </div>
        </div>
      </section>

      {res.error && <Alert tone="error">Could not load the dashboard: {res.error.message}</Alert>}

      {/* D1 + D5 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        {counts.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            className="group flex flex-col rounded-2xl border border-slate-200/70 bg-card p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_30px_-18px_rgba(15,23,42,0.18)] transition-all hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-[0_18px_40px_-20px_rgba(10,77,95,0.35)] sm:p-5"
          >
            <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl ring-1 ring-inset sm:h-10 sm:w-10", c.tile)}>{c.icon}</span>
            <span className={cn("mt-3 text-2xl font-bold tracking-tight text-slate-900 tabular-nums sm:mt-4 sm:text-3xl", c.value > 0 && c.tone)}>
              {c.value}
            </span>
            <span className="mt-0.5 text-sm font-medium text-slate-500">{c.label}</span>
            <span className="mt-3 hidden items-center gap-1 text-xs font-medium text-slate-400 sm:inline-flex transition-colors group-hover:text-indigo-600">
              View tasks <IconArrowRight width={12} height={12} />
            </span>
          </Link>
        ))}
      </div>

      {/* What needs a push: reviews waiting and work that has not moved */}
      <div className={cn("grid gap-6", canReview && "lg:grid-cols-2")}>
        {canReview && (
          <Card>
            <CardHeader>
              <CardTitle>
                Waiting for your review{" "}
                <Link
                  href="/tasks?due=review"
                  className="ml-1 rounded-full bg-sky-50 px-2 py-0.5 align-middle text-xs font-semibold text-sky-700 hover:bg-sky-100"
                >
                  {reviewCount ?? toReview.length}
                </Link>
              </CardTitle>
              <CardDescription>Prepared by the team. Open one to approve and file it, or send it back with a note.</CardDescription>
            </CardHeader>
            <CardContent>
              {toReview.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting for you.</p> : attention(toReview, true)}
              {(reviewCount ?? 0) > toReview.length && (
                <Link href="/tasks?due=review" className="mt-2 inline-block text-sm text-primary hover:underline">
                  See all {reviewCount}
                </Link>
              )}
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>
              Stuck work{" "}
              <Link
                href="/tasks?due=stuck"
                className={cn(
                  "ml-1 rounded-full px-2 py-0.5 align-middle text-xs font-semibold",
                  (stuckCount ?? 0) > 0 ? "bg-rose-50 text-rose-700 hover:bg-rose-100" : "bg-slate-100 text-slate-600",
                )}
              >
                {stuckCount ?? stuck.length}
              </Link>
            </CardTitle>
            <CardDescription>Open tasks whose status has not changed for a while, longest first.</CardDescription>
          </CardHeader>
          <CardContent>
            {stuck.length === 0 ? <p className="text-sm text-muted-foreground">Nothing stuck. Everything is moving.</p> : attention(stuck)}
            {(stuckCount ?? 0) > stuck.length && (
              <Link href="/tasks?due=stuck" className="mt-2 inline-block text-sm text-primary hover:underline">
                See all {stuckCount}
              </Link>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* D4 / F6 */}
        <Card>
          <CardHeader>
            <CardTitle>
              Follow-ups due today{" "}
              <Link
                href="/tasks?due=followup"
                className="ml-1 rounded-full bg-indigo-50 px-2 py-0.5 align-middle text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                {summary.follow_ups_today}
              </Link>
            </CardTitle>
            <CardDescription>Tasks waiting on the client whose next follow-up date is today or earlier.</CardDescription>
          </CardHeader>
          <CardContent>
            {followUps.length === 0 ? (
              <p className="text-sm text-muted-foreground">No follow-ups due today.</p>
            ) : (
              <ul className="divide-y text-sm">
                {followUps.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                    <Avatar name={t.clients?.name ?? t.title} square />
                    <div className="min-w-0 flex-1">
                      <Link href={`/tasks/${t.id}`} className="font-medium hover:underline">
                        {t.title}
                      </Link>
                      <div className="truncate text-xs text-muted-foreground">
                        {t.clients?.name ?? ""}
                        {isManager && t.assigned_to ? ` · ${userName.get(t.assigned_to) ?? ""}` : ""}
                      </div>
                    </div>
                    <span
                      className={cn(
                        "whitespace-nowrap text-xs",
                        t.next_follow_up_on < today && "rounded-md bg-red-50 px-1.5 py-0.5 font-medium text-red-700 ring-1 ring-inset ring-red-200",
                      )}
                    >
                      {formatDate(t.next_follow_up_on)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {summary.follow_ups_today > followUps.length && (
              <Link href="/tasks?due=followup" className="mt-2 inline-block text-sm text-primary hover:underline">
                See all {summary.follow_ups_today}
              </Link>
            )}
          </CardContent>
        </Card>

        {/* D3 */}
        <Card>
          <CardHeader>
            <CardTitle>{isManager ? "Staff-wise workload" : "My workload"}</CardTitle>
            <CardDescription>
              Open tasks and how many of them are overdue.{" "}
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full bg-rose-400" /> overdue
              </span>{" "}
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full bg-indigo-400" /> on time
              </span>
            </CardDescription>
          </CardHeader>
          <CardContent>
            {workload.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open tasks.</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {(() => {
                  const max = Math.max(1, ...workload.map((x) => x.open));
                  return workload.map((w) => (
                    <li key={w.user_id ?? "none"} className="flex items-center gap-3">
                      <Avatar name={w.name} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="truncate font-medium text-slate-800">{w.name}</span>
                          <span className="flex shrink-0 items-baseline gap-3 text-xs text-slate-500">
                            <Link href={w.href} className="hover:text-indigo-600">
                              <span className="text-sm font-semibold text-slate-900 tabular-nums">{w.open}</span> open
                            </Link>
                            <Link
                              href={`${w.href}&due=overdue`}
                              className={cn("hover:underline", w.overdue > 0 ? "font-semibold text-rose-600" : "hover:text-indigo-600")}
                            >
                              <span className="text-sm tabular-nums">{w.overdue}</span> overdue
                            </Link>
                          </span>
                        </div>
                        <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-slate-100">
                          <span
                            className="h-full bg-rose-400"
                            style={{ width: `${(Math.min(w.overdue, w.open) / max) * 100}%` }}
                          />
                          <span
                            className="h-full bg-indigo-400"
                            style={{ width: `${(Math.max(0, w.open - w.overdue) / max) * 100}%` }}
                          />
                        </div>
                      </div>
                    </li>
                  ));
                })()}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Team capacity: who has how much work, and who has room for more */}
      {capacity && (
        <Card>
          <CardHeader>
            <CardTitle>
              Team capacity{" "}
              <span
                className={cn(
                  "ml-1 rounded-full px-2 py-0.5 align-middle text-xs font-semibold ring-1 ring-inset",
                  overloaded > 0 ? LOAD_STYLES.heavy : LOAD_STYLES.room,
                )}
              >
                {overloaded > 0 ? `${overloaded} overloaded` : "All balanced"}
              </span>
            </CardTitle>
            <CardDescription>
              Open tasks given to each person, by stage. The team average is{" "}
              <span className="font-semibold text-slate-700">{capacity.average.toFixed(1).replace(/\.0$/, "")}</span> open tasks per
              person; &ldquo;Overloaded&rdquo; is half as much again, &ldquo;Has room&rdquo; is well below it. Click a number to
              see those tasks.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {capacity.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active users yet.</p>
            ) : (
              <>
                {/* Phones: one block per person */}
                <ul className="flex flex-col divide-y sm:hidden">
                  {capacity.rows.map((r) => {
                    const href = `/tasks?staff=${r.user_id ?? "none"}`;
                    return (
                      <li key={r.user_id ?? "none"} className="py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={r.name} />
                          <Link href={href} className="min-w-0 flex-1 truncate font-medium text-slate-800">
                            {r.name}
                          </Link>
                          {r.user_id ? (
                            <span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", LOAD_STYLES[r.level])}>
                              {LOAD_LABELS[r.level]}
                            </span>
                          ) : (
                            <span className="whitespace-nowrap text-xs text-amber-700">Needs a person</span>
                          )}
                        </div>
                        <p className="mt-1.5 pl-[2.875rem] text-xs text-slate-500">
                          <Link href={href} className="font-semibold text-slate-900">
                            {r.open} open
                          </Link>
                          {CAPACITY_COLUMNS.filter((c) => r.byStatus[c.key] > 0).map((c) => (
                            <span key={c.key}> · {r.byStatus[c.key]} {c.label.toLowerCase()}</span>
                          ))}
                          {r.dueThisWeek > 0 && <span className="text-amber-600"> · {r.dueThisWeek} due this week</span>}
                          {r.overdue > 0 && <span className="font-semibold text-rose-600"> · {r.overdue} overdue</span>}
                        </p>
                      </li>
                    );
                  })}
                </ul>
                <div className="hidden sm:block">
                  <TableScroll>
                  <table className="w-full min-w-[760px] border-collapse text-sm">
                    <thead>
                      <tr className="text-left text-xs text-slate-500">
                        <th className="px-2 py-2 font-medium normal-case tracking-normal">Person</th>
                        <th className="px-2 py-2 font-medium normal-case tracking-normal">Load</th>
                        <th className="px-2 py-2 font-medium normal-case tracking-normal">Open tasks</th>
                        {CAPACITY_COLUMNS.map((c) => (
                          <th key={c.key} className="px-2 py-2 text-center font-medium normal-case tracking-normal">
                            {c.label}
                          </th>
                        ))}
                        <th className="px-2 py-2 text-center font-medium normal-case tracking-normal">Due this week</th>
                        <th className="px-2 py-2 text-center font-medium normal-case tracking-normal">Overdue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const max = Math.max(1, ...capacity.rows.map((r) => r.open));
                        return capacity.rows.map((r) => {
                          const href = `/tasks?staff=${r.user_id ?? "none"}`;
                          const num = (n: number, to: string, tone?: string) =>
                            n === 0 ? (
                              <span className="text-slate-300">0</span>
                            ) : (
                              <Link href={to} className={cn("font-semibold tabular-nums hover:underline", tone ?? "text-slate-800")}>
                                {n}
                              </Link>
                            );
                          return (
                            <tr key={r.user_id ?? "none"} className="border-t">
                              <td className="px-2 py-2.5">
                                <span className="flex items-center gap-2.5">
                                  <Avatar name={r.name} />
                                  <span className="min-w-0">
                                    <span className="block truncate font-medium text-slate-800">{r.name}</span>
                                    {r.role && (
                                      <span className="block text-xs text-muted-foreground">
                                        {ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role}
                                      </span>
                                    )}
                                  </span>
                                </span>
                              </td>
                              <td className="px-2 py-2.5">
                                {r.user_id ? (
                                  <span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", LOAD_STYLES[r.level])}>
                                    {LOAD_LABELS[r.level]}
                                  </span>
                                ) : (
                                  <span className="whitespace-nowrap text-xs text-amber-700">Needs a person</span>
                                )}
                              </td>
                              <td className="px-2 py-2.5">
                                <span className="flex items-center gap-2">
                                  <span className="w-8 text-right">{num(r.open, href)}</span>
                                  <span className="flex h-2 w-28 overflow-hidden rounded-full bg-slate-100">
                                    <span className="h-full bg-indigo-400" style={{ width: `${(r.open / max) * 100}%` }} />
                                  </span>
                                </span>
                              </td>
                              {CAPACITY_COLUMNS.map((c) => (
                                <td key={c.key} className="px-2 py-2.5 text-center">
                                  {num(r.byStatus[c.key], `${href}&status=${c.key}`)}
                                </td>
                              ))}
                              <td className="px-2 py-2.5 text-center">{num(r.dueThisWeek, `${href}&due=week`, "text-amber-600")}</td>
                              <td className="px-2 py-2.5 text-center">{num(r.overdue, `${href}&due=overdue`, "text-rose-600")}</td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                  </TableScroll>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* D2 */}
      <Card>
        <CardHeader>
          <CardTitle>Compliance status grid</CardTitle>
          <CardDescription>
            One row per client (per GSTIN if it has more than one), one column per period. Click a cell to open the task. Red means overdue; a dash means no
            task yet.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!ct ? (
            <p className="text-sm text-muted-foreground">Add a compliance type to see the grid.</p>
          ) : (
            <>
              <Form key={JSON.stringify(params)} action="/dashboard" className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ct">Compliance</Label>
                  <Select id="ct" name="ct" defaultValue={ct.id}>
                    {gridTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="fy">Financial year</Label>
                  <Select id="fy" name="fy" defaultValue={String(fy)}>
                    {fyChoices.map((y) => (
                      <option key={y} value={y}>
                        {fyLabel(y)}
                      </option>
                    ))}
                  </Select>
                </div>
                {tags.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="grid-tag">Client tag</Label>
                    <Select id="grid-tag" name="tag" defaultValue={gridTag}>
                      <option value="">All clients</option>
                      {tags.map((t) => (
                        <option key={t.tag} value={t.tag}>
                          {t.tag}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                <Button type="submit" variant="outline">
                  Show
                </Button>
              </Form>
              {grid && grid.rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {gridTag
                    ? `No clients tagged “${gridTag}” have ${ct.name} for ${fyLabel(fy)}.`
                    : isManager
                    ? `No clients are mapped to ${ct.name} and there are no tasks for ${fyLabel(fy)}.`
                    : `You have no ${ct.name} tasks for ${fyLabel(fy)}.`}
                </p>
              ) : (
                grid && (
                  <TableScroll tall>
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr>
                          <th className="sticky left-0 bg-card px-2 py-1 text-left font-medium normal-case tracking-normal">Client</th>
                          {grid.periods.map((p) => (
                            <th key={p} className="whitespace-nowrap px-1 py-1 text-center font-medium normal-case tracking-normal">
                              {p.replace(` ${fyLabel(fy)}`, "")}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {grid.rows.map((r) => (
                          <tr key={`${r.client.id}|${r.client.gstin ?? ""}`} className="border-t">
                            <td className="sticky left-0 max-w-56 truncate bg-card px-2 py-1">
                              <Link
                                href={`/clients/${r.client.id}`}
                                className="hover:underline"
                                title={r.client.gstin ? `${r.client.name} · ${r.client.gstin}` : r.client.name}
                              >
                                {r.client.name}
                              </Link>
                              {r.client.gstinLabel && (
                                <span className="ml-1 text-[11px] text-muted-foreground">· {r.client.gstinLabel}</span>
                              )}
                            </td>
                            {r.cells.map((c, i) => (
                              <td key={grid!.periods[i]} className="px-0.5 py-0.5 text-center">
                                {c ? (
                                  <Link
                                    href={`/tasks/${c.taskId}`}
                                    title={`${TASK_STATUS_LABELS[c.status]}${c.due ? ` · due ${formatDate(c.due)}` : ""}${c.overdue ? " · overdue" : ""}`}
                                    className={cn(
                                      "block whitespace-nowrap rounded-md px-1 py-1 font-medium ring-1 ring-inset",
                                      c.overdue ? "bg-red-500 text-white ring-red-500" : TASK_STATUS_STYLES[c.status],
                                    )}
                                  >
                                    {GRID_LABELS[c.status]}
                                  </Link>
                                ) : (
                                  <span className="block py-1 text-muted-foreground">–</span>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableScroll>
                )
              )}
              <div className="flex flex-wrap gap-2 text-xs">
                {TASK_STATUSES.map((s) => (
                  <span key={s} className={cn("rounded-full px-2.5 py-0.5 ring-1 ring-inset", TASK_STATUS_STYLES[s])}>
                    {GRID_LABELS[s]} = {TASK_STATUS_LABELS[s]}
                  </span>
                ))}
                <span className="rounded-full bg-red-500 px-2.5 py-0.5 text-white">Overdue</span>
              </div>
            </>
          )}
        </CardContent>
      </Card>

    </div>
  );
}
