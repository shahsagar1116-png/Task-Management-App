import { TableScroll } from "@/components/ui/table-scroll";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { NotAllowed } from "../../not-allowed";
import { firmStaff } from "../../clients/query";
import { DueDateForm } from "./due-date-form";

export const metadata = { title: "Edit due date" };

const FIELD_LABELS: Record<string, string> = {
  created: "Added",
  due_date: "Due date changed",
  extended_due_date: "Extended due date changed",
  deleted: "Archived",
  restored: "Unarchived",
};

export default async function DueDatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ changed?: string }>;
}) {
  const session = await requireSession();
  if (!can(session, "compliance_setup")) return <NotAllowed who="someone allowed to set up compliances and due dates" />;
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();

  const logP = supabase
    .from("due_date_changes")
    .select("id, user_id, field, old_value, new_value, note, at")
    .eq("due_date_id", id)
    .order("at", { ascending: false })
    .limit(200)
    .returns<
      { id: string; user_id: string | null; field: string; old_value: string | null; new_value: string | null; note: string | null; at: string }[]
    >();
  const staffP = firmStaff();
  const { data: d } = await supabase
    .from("due_dates")
    .select("id, period_label, period_start, period_end, due_date, extended_due_date, notes, compliance_types(name)")
    .eq("id", id)
    .eq("is_deleted", false)
    .maybeSingle<{
      id: string;
      period_label: string;
      period_start: string | null;
      period_end: string | null;
      due_date: string;
      extended_due_date: string | null;
      notes: string | null;
      compliance_types: { name: string } | null;
    }>();
  if (!d) notFound();

  const [{ data: log }, staff] = await Promise.all([logP, staffP]);
  const staffName = new Map(staff.map((s) => [s.id, s.name]));
  const time = (at: string) =>
    `${formatDate(at)} ${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(new Date(at))}`;

  return (
    <div className="flex flex-col gap-4">
      <Link href="/due-dates" className="text-sm text-muted-foreground hover:underline">
        ← Due-date calendar
      </Link>
      {sp.changed !== undefined && (
        <Alert tone="success">
          Saved. {Number(sp.changed) === 1 ? "1 open task" : `${Number(sp.changed) || 0} open tasks`} moved to the new date.
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>
            {d.compliance_types?.name} – {d.period_label}
          </CardTitle>
          <CardDescription>
            Period {formatDate(d.period_start)} to {formatDate(d.period_end)}. For a government extension, keep the
            original due date and enter the new date under “Extended due date”, with the notification reference.
            Every open task of this compliance and period moves to the new date.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DueDateForm
            id={d.id}
            initial={{ due_date: d.due_date, extended_due_date: d.extended_due_date ?? "", notes: d.notes ?? "" }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change history</CardTitle>
        </CardHeader>
        <CardContent>
          <TableScroll>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-medium">When</th>
                <th className="py-2 pr-4 font-medium">Who</th>
                <th className="py-2 pr-4 font-medium">Change</th>
                <th className="py-2 pr-4 font-medium">Old date</th>
                <th className="py-2 pr-4 font-medium">New date</th>
                <th className="py-2 font-medium">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(log ?? []).map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-4 whitespace-nowrap">{time(l.at)}</td>
                  <td className="py-2 pr-4">{l.user_id ? (staffName.get(l.user_id) ?? "") : "System"}</td>
                  <td className="py-2 pr-4">{FIELD_LABELS[l.field] ?? l.field}</td>
                  <td className="py-2 pr-4 whitespace-nowrap">{formatDate(l.old_value)}</td>
                  <td className="py-2 pr-4 whitespace-nowrap">{formatDate(l.new_value)}</td>
                  <td className="py-2">{l.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </TableScroll>
        </CardContent>
      </Card>
    </div>
  );
}
