import { TableScroll } from "@/components/ui/table-scroll";
import Form from "next/form";
import Link from "next/link";
import { MobileCollapse } from "@/components/ui/mobile-collapse";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { CATEGORIES, defaultFillYears, fyLabel, fyStartYear, todayIst } from "@/lib/compliance";
import { listComplianceTypes } from "@/lib/compliance-db";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { NotAllowed } from "../not-allowed";
import { fillCalendarAction } from "./actions";

export const metadata = { title: "Due-date calendar" };

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

type Row = {
  id: string;
  compliance_type_id: string;
  period_label: string;
  period_start: string | null;
  period_end: string | null;
  due_date: string;
  extended_due_date: string | null;
  notes: string | null;
};

export default async function DueDatesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await requireSession();
  if (!can(session, "compliance_setup")) return <NotAllowed who="someone allowed to set up compliances and due dates" />;
  const sp = await searchParams;
  const today = todayIst();
  const thisFy = fyStartYear(today);
  const years = [thisFy - 2, ...defaultFillYears(today), thisFy + 2];

  const fyParam = one(sp.fy);
  const fy = fyParam === "all" ? null : years.includes(Number(fyParam)) ? Number(fyParam) : thisFy;
  const typeF = one(sp.type);
  const category = one(sp.category);
  const show = one(sp.show) || "upcoming"; // upcoming | all | extended

  const supabase = await createClient();
  // The total doesn't depend on the filters, so fetch it alongside.
  const totalP = supabase.from("due_dates").select("id", { count: "exact", head: true }).eq("is_deleted", false);
  const { types } = await listComplianceTypes(supabase);
  const typeById = new Map(types.map((t) => [t.id, t]));

  const build = () => {
    let q = supabase
      .from("due_dates")
      .select("id, compliance_type_id, period_label, period_start, period_end, due_date, extended_due_date, notes")
      .eq("is_deleted", false);
    if (fy !== null) q = q.gte("period_start", `${fy}-04-01`).lte("period_start", `${fy + 1}-03-31`);
    if (typeById.has(typeF)) q = q.eq("compliance_type_id", typeF);
    else if ((CATEGORIES as readonly string[]).includes(category)) {
      q = q.in("compliance_type_id", types.filter((t) => t.category === category).map((t) => t.id));
    }
    if (show === "upcoming") q = q.or(`due_date.gte.${today},extended_due_date.gte.${today}`);
    if (show === "extended") q = q.not("extended_due_date", "is", null);
    return q.order("due_date").order("period_label").order("id");
  };
  const [{ data, error }, { count: total }] = await Promise.all([
    fetchAll<Row>(build, 5000),
    totalP,
  ]);
  const rows = data.filter((r) => typeById.has(r.compliance_type_id));

  const fillYears = defaultFillYears(today);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Due-date calendar</h1>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Link href="/compliances" className={buttonVariants({ variant: "outline" })}>
            Compliance types and rules
          </Link>
          <form action={fillCalendarAction}>
            <SubmitButton variant={total ? "outline" : "default"} pendingText="Filling calendar…">
              Fill calendar {fyLabel(fillYears[0])} to {fyLabel(fillYears[2])}
            </SubmitButton>
          </form>
        </div>
      </div>

      {sp.filled !== undefined && (
        <Alert tone="success">
          {Number(sp.filled) > 0
            ? `${sp.filled} due date(s) added from the default rules. Dates already in the calendar were not changed.`
            : "The calendar is already complete for these years. Nothing was changed."}
        </Alert>
      )}
      {sp.fillerror && <Alert tone="error">Could not fill the calendar: {one(sp.fillerror)}</Alert>}
      {!total && (
        <Alert>
          The calendar is empty. Click <b>Fill calendar</b> to add every due date for {fyLabel(fillYears[0])},{" "}
          {fyLabel(fillYears[1])} and {fyLabel(fillYears[2])} from the default rules. You can then change any date.
        </Alert>
      )}

      <MobileCollapse label="Filters">
      <Card>
        <CardContent className="pt-6">
          <Form key={JSON.stringify(sp)} action="/due-dates" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fy">Year</Label>
              <Select id="fy" name="fy" defaultValue={fy === null ? "all" : String(fy)}>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {fyLabel(y)}
                  </option>
                ))}
                <option value="all">All years</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="category">Category</Label>
              <Select id="category" name="category" defaultValue={category}>
                <option value="">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="type">Compliance</Label>
              <Select id="type" name="type" defaultValue={typeF}>
                <option value="">All compliances</option>
                {types
                  .filter((t) => t.frequency !== "one-time")
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="show">Show</Label>
              <Select id="show" name="show" defaultValue={show}>
                <option value="upcoming">Today and later</option>
                <option value="all">All dates, past ones too</option>
                <option value="extended">Extended only</option>
              </Select>
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit">Show</Button>
              <Link href="/due-dates" className={buttonVariants({ variant: "ghost" })}>
                Clear
              </Link>
            </div>
          </Form>
          <p className="mt-3 text-xs text-muted-foreground">
            “Year” is the financial year the period belongs to. The year is chosen by the period, so the
            income tax return for AY 2027-28 is under FY 2026-27. Dates already over are hidden; pick “All dates” to
            see them.
          </p>
        </CardContent>
      </Card>
      </MobileCollapse>

      {error && <p className="text-sm text-destructive">Could not load due dates: {error.message}</p>}

      <Card>
        <CardContent className="p-0 sm:p-0">
          <TableScroll tall className="rounded-2xl">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Compliance</th>
                <th className="px-4 py-2 font-medium">Period</th>
                <th className="px-4 py-2 font-medium">Due date</th>
                <th className="px-4 py-2 font-medium">Extended to</th>
                <th className="px-4 py-2 font-medium">Note</th>
                <th className="px-4 py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => {
                const t = typeById.get(r.compliance_type_id)!;
                const effective = r.extended_due_date ?? r.due_date;
                return (
                  <tr key={r.id} className={cn("hover:bg-muted/40", effective < today && "text-muted-foreground")}>
                    <td className="px-4 py-2">{t.name}</td>
                    <td className="px-4 py-2 whitespace-nowrap">{r.period_label}</td>
                    <td className={cn("px-4 py-2 whitespace-nowrap", r.extended_due_date && "line-through")}>
                      {formatDate(r.due_date)}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap font-medium">{formatDate(r.extended_due_date)}</td>
                    <td className="px-4 py-2">{r.notes}</td>
                    <td className="px-4 py-2 text-right">
                      <Link href={`/due-dates/${r.id}`} className="text-primary hover:underline">
                        Edit
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No due dates match these filters.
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
