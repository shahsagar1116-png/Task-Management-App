import Link from "next/link";
import { can, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { todayIst } from "@/lib/compliance";
import type { Holiday } from "@/lib/holidays";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../not-allowed";
import { AddHolidayForm, HolidayRow } from "./holiday-forms";

export const metadata = { title: "Holidays" };

export default async function HolidaysPage() {
  const supabase = await createClient();
  const [session, { data, error }] = await Promise.all([
    requireSession(),
    fetchAll<Holiday>(() =>
      supabase.from("firm_holidays").select("id, day, name").eq("is_deleted", false).order("day").order("id").returns<Holiday[]>(),
    ),
  ]);
  if (!can(session, "compliance_setup")) return <NotAllowed who="someone allowed to change the due-date calendar" />;

  // This year and later first, then past years, newest first.
  const thisYear = todayIst().slice(0, 4);
  const all = [...new Set(data.map((h) => h.day.slice(0, 4)))].sort();
  const years = [...all.filter((y) => y >= thisYear), ...all.filter((y) => y < thisYear).reverse()];

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Holidays</h1>
        <p className="text-sm text-muted-foreground">
          These days are marked as holidays in everyone&apos;s{" "}
          <Link href="/calendar" className="underline">
            Calendar
          </Link>
          . Every Sunday is marked by itself. Due dates do not change.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Add a holiday</CardTitle>
          <CardDescription>For several days in a row, such as Diwali, also give the last date.</CardDescription>
        </CardHeader>
        <CardContent>
          <AddHolidayForm />
        </CardContent>
      </Card>

      {error && <Alert tone="error">Could not load the holidays: {error.message}</Alert>}
      {!error && years.length === 0 && <p className="text-sm text-muted-foreground">No holidays yet. Add your first one above.</p>}
      {years.map((y) => {
        const list = data.filter((h) => h.day.startsWith(y));
        return (
          <Card key={y}>
            <CardHeader>
              <CardTitle>
                {y} ({list.length} day{list.length === 1 ? "" : "s"})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y border-t">
                {list.map((h) => (
                  <HolidayRow key={h.id} {...h} />
                ))}
              </ul>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
