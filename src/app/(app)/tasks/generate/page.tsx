import { TableScroll } from "@/components/ui/table-scroll";
import Link from "next/link";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { GENERATE_DAYS_AHEAD, fillCalendar, generateTasks, listComplianceTypes } from "@/lib/compliance-db";
import { formatDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { Alert } from "@/components/ui/alert";
import { NotAllowed } from "../../not-allowed";
import { generateTasksAction } from "./actions";

export const metadata = { title: "Generate tasks" };

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

type Run = { at: string; run_by: string | null; created_count: number; users: { name: string } | null };

function formatTime(at: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: true }).format(
    new Date(at),
  );
}

export default async function GenerateTasksPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await requireSession();
  if (!can(session, "generate_tasks")) return <NotAllowed who="someone allowed to generate tasks" />;
  const sp = await searchParams;
  const created = one(sp.created);
  const actionError = one(sp.error);

  const supabase = await createClient();
  // Make sure the calendar has this and next year's dates before looking ahead.
  const { types } = await listComplianceTypes(supabase);
  const fill = await fillCalendar(supabase, { firmId: session.user.firm_id, types });
  const [{ tasks, count, error }, { data: runs }] = await Promise.all([
    generateTasks(supabase, { preview: true }),
    supabase
      .from("task_generation_runs")
      .select("at, run_by, created_count, users(name)")
      .order("at", { ascending: false })
      .limit(5)
      .returns<Run[]>(),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Generate tasks</h1>
        <Link href="/tasks" className={buttonVariants({ variant: "outline" }) + " ml-auto"}>
          Back to tasks
        </Link>
      </div>

      <p className="text-sm text-muted-foreground">
        For every client compliance that is ticked and active, the app creates a task for each period due in the next{" "}
        {GENERATE_DAYS_AHEAD} days, with the assignee from the mapping, the due date from the calendar and the document
        checklist. It runs by itself every morning at about 7 AM. A task that already exists (or was archived) is never
        created again.
      </p>

      {created !== "" && (
        <Alert tone="success">
          {Number(created) === 1 ? "1 task created." : `${Number(created) || 0} tasks created.`}{" "}
          <Link href="/tasks?status=open" className="underline">
            Open the task list
          </Link>
        </Alert>
      )}
      {actionError && <Alert tone="error">Could not create tasks: {actionError}</Alert>}
      {fill.error && <Alert tone="error">Could not fill the due-date calendar: {fill.error}</Alert>}
      {error && <Alert tone="error">Could not load the preview: {error}</Alert>}
      {fill.added > 0 && (
        <Alert>{fill.added} default due dates were added to the calendar first.</Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            {count === 0
              ? "No new tasks to create"
              : count === 1
                ? "1 task will be created"
                : `${count} tasks will be created`}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {tasks.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Every task due in the next {GENERATE_DAYS_AHEAD} days already exists. If you expected some, check that the
              client&apos;s compliance is ticked on the client page with the right start period, and that the period has a
              date on the Due dates page.
            </p>
          ) : (
            <>
              <TableScroll tall>
                <table className="w-full text-sm">
                  <thead className="border-b text-left text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Client</th>
                      <th className="py-2 pr-4 font-medium">Task</th>
                      <th className="py-2 pr-4 font-medium">Assigned to</th>
                      <th className="py-2 font-medium">Due date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((t) => (
                      <tr key={`${t.client_id}-${t.compliance_type_id}-${t.period_label}-${t.title}`} className="border-b last:border-0">
                        <td className="py-2 pr-4">{t.client_name}</td>
                        <td className="py-2 pr-4">{t.title}</td>
                        <td className="py-2 pr-4">{t.assignee_name ?? <span className="text-amber-700">Not assigned</span>}</td>
                        <td className="py-2">{formatDate(t.due_date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
              {count > tasks.length && (
                <p className="text-sm text-muted-foreground">
                  The list shows the first {tasks.length}. All {count} will be created.
                </p>
              )}
              <form action={generateTasksAction}>
                <SubmitButton pendingText="Creating tasks…">
                  {count === 1 ? "Create 1 task" : `Create ${count} tasks`}
                </SubmitButton>
              </form>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent runs</CardTitle>
        </CardHeader>
        <CardContent>
          {!runs?.length ? (
            <p className="text-sm text-muted-foreground">No runs yet.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {runs.map((r) => (
                <li key={r.at}>
                  {formatDate(r.at)} {formatTime(r.at)}: {r.run_by ? (r.users?.name ?? "A user") : "Daily 7 AM job"},{" "}
                  {r.created_count === 1 ? "1 task created" : `${r.created_count} tasks created`}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
