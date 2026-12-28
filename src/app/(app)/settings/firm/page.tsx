import { requireSession } from "@/lib/session";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../not-allowed";
import { firmCodeFormat } from "../../clients/query";
import { CodeFormatForm } from "./code-format-form";
import { ReminderForm } from "./reminder-form";
import { MorningForm } from "./morning-form";
import { createClient } from "@/lib/supabase/server";
import { listTemplates } from "@/lib/followups-db";
import { emailConfigured, emailTestMode } from "@/lib/email";

export const metadata = { title: "Firm settings" };

export default async function FirmSettingsPage() {
  const session = await requireSession();
  if (session.user.role !== "partner") return <NotAllowed who="a partner" />;
  const supabase = await createClient();
  const [format, { data: firm }, { templates }] = await Promise.all([
    firmCodeFormat(),
    supabase
      .from("firms")
      .select("auto_reminder_enabled, auto_reminder_days, auto_reminder_template_id, morning_emails_enabled")
      .eq("id", session.user.firm_id)
      .maybeSingle<{
        auto_reminder_enabled: boolean;
        auto_reminder_days: number;
        auto_reminder_template_id: string | null;
        morning_emails_enabled: boolean;
      }>(),
    listTemplates(supabase, { activeOnly: true }),
  ]);
  const reminderTemplate =
    firm?.auto_reminder_template_id ?? templates.find((t) => t.name === "Reminder (English)")?.id ?? "";

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Firm settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Client code format</CardTitle>
          <CardDescription>
            When a client is added or imported without a client code, the app gives the next number in this format.
            Codes already given to clients do not change; you can edit any client&apos;s code by hand.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CodeFormatForm initial={format} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Automatic follow-up reminders</CardTitle>
          <CardDescription>
            While a task is “Waiting on client”, the app can email the client a reminder every few days, listing the
            documents still pending. It is sent with the 7 AM daily job and shows in the task’s follow-up log as
            “Automatic reminder”. Only clients with an email address get it.
            {emailTestMode("client") && ` Test mode is on: these emails go to ${emailTestMode("client")} instead.`}
            {!emailConfigured() && " Email sending is not set up yet, so no reminders go out until it is."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ReminderForm
            initial={{
              enabled: firm?.auto_reminder_enabled ?? false,
              days: firm?.auto_reminder_days ?? 3,
              templateId: reminderTemplate,
            }}
            templates={templates.map((t) => ({ id: t.id, name: t.name }))}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>8 AM emails</CardTitle>
          <CardDescription>
            Every morning at about 8 AM, each person gets an email listing their tasks that are overdue or due in the
            next 7 days (no email if they have none), and each partner gets a firm summary: the dashboard counts, work
            per person and the overdue list.
            {emailTestMode("team") && ` Test mode is on: these emails go to ${emailTestMode("team")} instead.`}
            {!emailConfigured() && " Email sending is not set up yet, so nothing goes out until it is."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MorningForm enabled={firm?.morning_emails_enabled ?? true} />
        </CardContent>
      </Card>
    </div>
  );
}
