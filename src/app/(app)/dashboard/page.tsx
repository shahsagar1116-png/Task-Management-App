import Link from "next/link";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { listComplianceTypes } from "@/lib/compliance-db";
import { fyLabel, fyStartYear, periodsForFy, todayIst } from "@/lib/compliance";
import { EMPTY_SUMMARY, GRID_LABELS, buildGrid, type DashboardSummary, type GridClient, type GridTask } from "@/lib/dashboard";
import { TASK_STATUSES, TASK_STATUS_LABELS, TASK_STATUS_STYLES } from "@/lib/tasks";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { userOptions } from "../tasks/query";

export const metadata = { title: "Dashboard" };

// What each role may do (spec Section 2). Shown so testers can check the rules.
const PERMISSIONS: { action: string; allowed: Record<Role, string> }[] = [
  { action: "Add or remove users", allowed: { partner: "Yes", manager: "No", staff: "No" } },
  { action: "Add, edit, import clients", allowed: { partner: "Yes", manager: "Yes", staff: "No" } },
  { action: "Edit compliance mapping and due dates", allowed: { partner: "Yes", manager: "Yes", staff: "No" } },
  { action: "See tasks", allowed: { partner: "All", manager: "All", staff: "Own tasks only" } },
  { action: "Create and assign tasks", allowed: { partner: "Yes", manager: "Yes", staff: "Own tasks only" } },
  { action: "Change task status", allowed: { partner: "Yes", manager: "Yes", staff: "Own tasks, up to Ready for review" } },
  { action: "Mark task Filed / Completed", allowed: { partner: "Yes", manager: "Yes", staff: "No" } },
  { action: "Archive clients or tasks", allowed: { partner: "Yes (can unarchive)", manager: "No", staff: "No" } },
];

type FollowUpRow = {
  id: string;
  title: string;
  next_follow_up_on: string;
  assigned_to: string | null;
  clients: { name: string } | null;
};
type GridTaskRow = GridTask & { clients: { name: string; client_code: string | null } | null };
type MappingRow = { client_id: string; clients: { name: string; client_code: string | null; active: boolean; is_deleted: boolean } | null };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const today = todayIst();
  const supabase = await createClient();

  // The login check and everything that does not depend on the chosen
  // compliance, in parallel. Row Level Security limits what staff get back.
  const [session, params, summaryRes, users, { types }, followUpsRes] = await Promise.all([
    requireSession(),
    searchParams,
    supabase.rpc("dashboard_summary", { p_today: today }),
    userOptions(),
    listComplianceTypes(supabase),
    supabase
      .from("tasks")
      .select("id, title, next_follow_up_on, assigned_to, clients(name)")
      .eq("is_deleted", false)
      .eq("status", "waiting_on_client")
      .lte("next_follow_up_on", today)
      .order("next_follow_up_on")
      .order("title")
      .limit(20)
      .returns<FollowUpRow[]>(),
  ]);
  const { user } = session;
  const isManager = user.role !== "staff";
  const summary: DashboardSummary = (summaryRes.data as DashboardSummary | null) ?? EMPTY_SUMMARY;
  const userName = new Map(users.map((u) => [u.id, u.name]));

  // Compliance-wise grid (D2): GSTR-3B for this financial year unless chosen.
  const gridTypes = types.filter((t) => t.frequency !== "one-time");
  const ct =
    gridTypes.find((t) => t.id === one(params.ct)) ?? gridTypes.find((t) => t.code === "GSTR3B") ?? gridTypes[0] ?? null;
  const thisFy = fyStartYear(today);
  const fyChoices = [thisFy - 1, thisFy, thisFy + 1];
  const fyParam = Number.parseInt(one(params.fy), 10);
  const fy = fyChoices.includes(fyParam) ? fyParam : thisFy;

  let grid: ReturnType<typeof buildGrid> | null = null;
  let gridError: string | null = null;
  if (ct) {
    const periods = periodsForFy(ct.frequency, fy, ct.annual_label).map((p) => p.label);
    const fetchTasks = async () => {
      const out: GridTaskRow[] = [];
      for (let from = 0; from < 10_000; from += 1000) {
        const { data, error } = await supabase
          .from("tasks")
          .select("id, client_id, period_label, status, due_date, clients(name, client_code)")
          .eq("is_deleted", false)
          .eq("compliance_type_id", ct.id)
          .in("period_label", periods)
          .order("id")
          .range(from, from + 999)
          .returns<GridTaskRow[]>();
        if (error) return { rows: out, error: error.message };
        out.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return { rows: out, error: null };
    };
    // Staff see only their own tasks, so their grid lists only those clients.
    const fetchMappings = async () => {
      if (!isManager) return { rows: [] as MappingRow[], error: null };
      const { data, error } = await supabase
        .from("client_compliances")
        .select("client_id, clients(name, client_code, active, is_deleted)")
        .eq("compliance_type_id", ct.id)
        .eq("is_deleted", false)
        .eq("active", true)
        .limit(5000)
        .returns<MappingRow[]>();
      return { rows: data ?? [], error: error?.message ?? null };
    };
    const [tasksRes, mapRes] = await Promise.all([fetchTasks(), fetchMappings()]);
    gridError = tasksRes.error ?? mapRes.error;
    const clients: GridClient[] = mapRes.rows
      .filter((m) => m.clients && m.clients.active && !m.clients.is_deleted)
      .map((m) => ({ id: m.client_id, name: m.clients!.name, code: m.clients!.client_code }));
    grid = buildGrid({
      periods,
      clients,
      tasks: tasksRes.rows.map((t) => ({
        ...t,
        client: { id: t.client_id, name: t.clients?.name ?? "", code: t.clients?.client_code ?? null },
      })),
      today,
    });
  }

  const counts: { label: string; value: number; href: string; tone?: string; accent: string }[] = [
    { label: "Overdue", value: summary.overdue, href: "/tasks?due=overdue", tone: "text-red-600", accent: "bg-red-500" },
    { label: "Due this week", value: summary.due_this_week, href: "/tasks?due=week", tone: "text-amber-600", accent: "bg-amber-400" },
    { label: "Waiting on client", value: summary.waiting_on_client, href: "/tasks?status=waiting_on_client", accent: "bg-violet-500" },
    { label: "Ready for review", value: summary.ready_for_review, href: "/tasks?status=ready_for_review", accent: "bg-sky-500" },
    { label: "Completed this month", value: summary.completed_this_month, href: "/tasks?due=done", tone: "text-emerald-600", accent: "bg-emerald-500" },
  ];

  const workload = summary.workload.map((w) => ({
    ...w,
    name: w.user_id ? (userName.get(w.user_id) ?? "Unknown") : "Not assigned",
    href: `/tasks?staff=${w.user_id ?? "none"}`,
  }));
  const followUps = followUpsRes.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Welcome, {user.name}</h1>
        <p className="text-sm text-muted-foreground">
          {isManager ? "Firm summary" : "Your workload"} as on {formatDate(today)}. Click any number to see the tasks behind it.
        </p>
      </div>

      {summaryRes.error && <Alert tone="error">Could not load the dashboard counts: {summaryRes.error.message}</Alert>}

      {/* D1 + D5 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {counts.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            className="group relative overflow-hidden rounded-xl border bg-card p-4 pl-5 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] transition-all hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
          >
            <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", c.accent)} />
            <div className="text-sm font-medium text-muted-foreground">{c.label}</div>
            <div className={cn("mt-1 text-3xl font-bold tracking-tight", c.value > 0 && c.tone)}>{c.value}</div>
            <div className="mt-1 text-xs text-slate-400 transition-colors group-hover:text-indigo-600">View tasks →</div>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* D4 / F6 */}
        <Card>
          <CardHeader>
            <CardTitle>
              Follow-ups due today{" "}
              <Link href="/tasks?due=followup" className="text-base font-normal text-primary hover:underline">
                ({summary.follow_ups_today})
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
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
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
            <CardDescription>Open tasks and how many of them are overdue.</CardDescription>
          </CardHeader>
          <CardContent>
            {workload.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open tasks.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 font-medium">Person</th>
                    <th className="py-2 text-right font-medium">Open</th>
                    <th className="py-2 text-right font-medium">Overdue</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {workload.map((w) => (
                    <tr key={w.user_id ?? "none"}>
                      <td className="py-2">{w.name}</td>
                      <td className="py-2 text-right">
                        <Link href={w.href} className="text-primary hover:underline">
                          {w.open}
                        </Link>
                      </td>
                      <td className="py-2 text-right">
                        <Link
                          href={`${w.href}&due=overdue`}
                          className={cn("hover:underline", w.overdue > 0 ? "font-semibold text-red-700" : "text-primary")}
                        >
                          {w.overdue}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* D2 */}
      <Card>
        <CardHeader>
          <CardTitle>Compliance status grid</CardTitle>
          <CardDescription>
            One row per client, one column per period. Click a cell to open the task. Red means overdue; a dash means no
            task yet.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!ct ? (
            <p className="text-sm text-muted-foreground">Add a compliance type to see the grid.</p>
          ) : (
            <>
              <form method="get" className="flex flex-wrap items-end gap-3">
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
                <Button type="submit" variant="outline">
                  Show
                </Button>
              </form>
              {gridError && <Alert tone="error">Could not load the grid: {gridError}</Alert>}
              {grid && grid.rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {isManager
                    ? `No clients are mapped to ${ct.name} and there are no tasks for ${fyLabel(fy)}.`
                    : `You have no ${ct.name} tasks for ${fyLabel(fy)}.`}
                </p>
              ) : (
                grid && (
                  <div className="overflow-x-auto">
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
                          <tr key={r.client.id} className="border-t">
                            <td className="sticky left-0 max-w-56 truncate bg-card px-2 py-1">
                              <Link href={`/clients/${r.client.id}`} className="hover:underline" title={r.client.name}>
                                {r.client.name}
                              </Link>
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
                  </div>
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

      <details className="rounded-xl border bg-card p-4 text-sm shadow-sm">
        <summary className="cursor-pointer font-medium">
          What you can do as {ROLE_LABELS[user.role].toLowerCase()}
        </summary>
        <ul className="mt-2 divide-y">
          {PERMISSIONS.map((p) => (
            <li key={p.action} className="flex justify-between gap-4 py-2">
              <span>{p.action}</span>
              <span className="font-medium">{p.allowed[user.role]}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
