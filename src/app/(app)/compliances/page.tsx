import { TableScroll } from "@/components/ui/table-scroll";
import Link from "next/link";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { FREQUENCY_LABELS, describeRule } from "@/lib/compliance";
import { listComplianceTypes } from "@/lib/compliance-db";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { NotAllowed } from "../not-allowed";

export const metadata = { title: "Compliance types" };

export default async function CompliancesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; added?: string; recalc?: string; tasks?: string }>;
}) {
  const session = await requireSession();
  if (!can(session, "compliance_setup") && !can(session, "compliance_mapping")) return <NotAllowed who="someone allowed to set up or map compliances" />;
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ types, error }, { data: maps }, { data: steps }] = await Promise.all([
    listComplianceTypes(supabase),
    // How many active clients each compliance is mapped to.
    fetchAll<{ compliance_type_id: string }>(() =>
      supabase
        .from("client_compliances")
        .select("compliance_type_id")
        .eq("is_deleted", false)
        .eq("active", true)
        .order("id"),
    ),
    fetchAll<{ compliance_type_id: string }>(() =>
      supabase.from("compliance_steps").select("compliance_type_id").eq("is_deleted", false).order("id"),
    ),
  ]);
  const mapped = new Map<string, number>();
  for (const m of maps) mapped.set(m.compliance_type_id, (mapped.get(m.compliance_type_id) ?? 0) + 1);

  const stepCount = new Map<string, number>();
  for (const s of steps) stepCount.set(s.compliance_type_id, (stepCount.get(s.compliance_type_id) ?? 0) + 1);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Compliance types</h1>
        <div className="ml-auto flex flex-wrap gap-2">
          {can(session, "compliance_mapping") && (
            <Link href="/compliances/bulk" className={buttonVariants()}>
              Map to many clients
            </Link>
          )}
          {can(session, "compliance_setup") && (
            <>
              <Link href="/due-dates" className={buttonVariants({ variant: "outline" })}>
                Due-date calendar
              </Link>
              <Link href="/compliances/new" className={buttonVariants({ variant: "outline" })}>
                Add compliance type
              </Link>
            </>
          )}
        </div>
      </div>

      {sp.saved && (
        <Alert tone="success">
          {sp.saved} saved.
          {Number(sp.recalc) > 0 && ` ${sp.recalc} upcoming due date(s) recalculated.`}
          {Number(sp.added) > 0 && ` ${sp.added} new date(s) added to the calendar.`}
          {Number(sp.tasks) > 0 && ` Steps changed on ${sp.tasks} open task(s).`}
        </Alert>
      )}
      {error && <p className="text-sm text-destructive">Could not load compliance types: {error}</p>}

      <Card>
        <CardContent className="p-0 sm:p-0">
          <TableScroll tall className="rounded-2xl">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="border-b bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Code</th>
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-4 py-2 font-medium">Category</th>
                <th className="px-4 py-2 font-medium">Frequency</th>
                <th className="px-4 py-2 font-medium">Default due date</th>
                <th className="px-4 py-2 font-medium">Work steps</th>
                <th className="px-4 py-2 font-medium">Checklist</th>
                <th className="px-4 py-2 font-medium">Clients</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {types.map((t) => (
                <tr key={t.id} className="hover:bg-muted/40">
                  <td className="px-4 py-2 font-mono text-xs">{t.code}</td>
                  <td className="px-4 py-2">
                    {can(session, "compliance_setup") ? (
                      <Link href={`/compliances/${t.id}`} className="font-medium text-primary hover:underline">
                        {t.name}
                      </Link>
                    ) : (
                      <span className="font-medium">{t.name}</span>
                    )}
                  </td>
                  <td className="px-4 py-2">{t.category}</td>
                  <td className="px-4 py-2">
                    {FREQUENCY_LABELS[t.frequency]}
                    {t.frequency === "annual" && <span className="text-muted-foreground"> ({t.annual_label})</span>}
                  </td>
                  <td className="px-4 py-2">{describeRule(t.default_due_rule)}</td>
                  <td className="px-4 py-2">{stepCount.get(t.id) ? `${stepCount.get(t.id)} steps` : "—"}</td>
                  <td className="px-4 py-2">{t.default_checklist.length ? `${t.default_checklist.length} documents` : "—"}</td>
                  <td className="px-4 py-2">
                    {t.frequency === "one-time" ? (
                      "—"
                    ) : (
                      <Link href={`/compliances/bulk?type=${t.id}`} className="text-primary hover:underline">
                        {mapped.get(t.id) ?? 0}
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
              {types.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                    No compliance types yet. Run the Phase 3 database update (0005_phase3_compliance.sql) to add the standard list.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </TableScroll>
        </CardContent>
      </Card>
    </div>
  );
}
