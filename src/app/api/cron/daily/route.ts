import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { COMPLIANCE_TYPE_COLUMNS, todayIst, type ComplianceType } from "@/lib/compliance";
import { fillCalendar, generateTasks } from "@/lib/compliance-db";
import { sendAutoReminders } from "@/lib/reminders";

// The daily 7 AM IST job (spec R1). Vercel Cron calls this address (see
// vercel.json) with "Authorization: Bearer <CRON_SECRET>". It fills each
// firm's due-date calendar, creates the recurring tasks for every firm, then
// sends the automatic follow-up email reminders (firms that turned them on).
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const { data: firms, error: firmsError } = await supabase
    .from("firms")
    .select("id")
    .eq("is_deleted", false)
    .returns<{ id: string }[]>();
  if (firmsError) return NextResponse.json({ error: firmsError.message }, { status: 500 });

  let datesAdded = 0;
  for (const firm of firms ?? []) {
    const { data: types, error } = await supabase
      .from("compliance_types")
      .select(COMPLIANCE_TYPE_COLUMNS)
      .eq("firm_id", firm.id)
      .eq("is_deleted", false)
      .returns<ComplianceType[]>();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const fill = await fillCalendar(supabase, { firmId: firm.id, types: types ?? [] });
    if (fill.error) return NextResponse.json({ error: fill.error }, { status: 500 });
    datesAdded += fill.added;
  }

  const { tasks, error } = await generateTasks(supabase, { preview: false });
  if (error) return NextResponse.json({ error }, { status: 500 });
  const reminders = await sendAutoReminders(supabase, todayIst());
  return NextResponse.json({
    ok: !reminders.error,
    datesAdded,
    tasksCreated: tasks.length,
    remindersSent: reminders.sent,
    remindersFailed: reminders.failed,
    remindersSkipped: reminders.skipped,
    ...(reminders.error ? { error: reminders.error } : {}),
  });
}
