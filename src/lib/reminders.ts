import "server-only";
import { complianceForMessage } from "@/lib/gst";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emailConfigured, sendEmail } from "@/lib/email";
import { FALLBACK_TEMPLATE, isEmail, renderTemplate, type Template } from "@/lib/followups";
import { TEMPLATE_COLUMNS } from "@/lib/followups-db";
import { addDays } from "@/lib/tasks";

// Automatic email reminders while a task is "Waiting on client" (spec F7).
// Called by the daily job with the secret-key client. Which tasks are due is
// decided in the database (due_auto_reminders in 0009_phase7_followups.sql).

const MAX_PER_RUN = 150;

type DueRow = { task_id: string; firm_id: string; template_id: string | null; days: number };
type TaskRow = {
  id: string;
  title: string;
  period_label: string | null;
  due_date: string | null;
  client_id: string;
  gstin: string | null;
  clients: { name: string; contact_person: string | null; email: string | null; gstins: string[] } | null;
  compliance_types: { name: string } | null;
  firms: { name: string; email: string | null } | null;
};

export async function sendAutoReminders(
  supabase: SupabaseClient,
  today: string,
): Promise<{ sent: number; failed: number; skipped: boolean; error: string | null }> {
  if (!emailConfigured()) return { sent: 0, failed: 0, skipped: true, error: null };

  const { data, error } = await supabase.rpc("due_auto_reminders", { p_today: today });
  const due = (data ?? []) as DueRow[];
  if (error) return { sent: 0, failed: 0, skipped: false, error: error.message };

  const templates = new Map<string, Template | null>();
  async function templateFor(row: DueRow): Promise<Template> {
    const key = `${row.firm_id}:${row.template_id ?? ""}`;
    if (!templates.has(key)) {
      let q = supabase.from("message_templates").select(TEMPLATE_COLUMNS).eq("firm_id", row.firm_id).eq("is_deleted", false);
      q = row.template_id ? q.eq("id", row.template_id) : q.eq("name", "Reminder (English)");
      const { data } = await q.maybeSingle<Template>();
      templates.set(key, data);
    }
    return templates.get(key) ?? FALLBACK_TEMPLATE;
  }

  let sent = 0;
  let failed = 0;
  for (const row of due.slice(0, MAX_PER_RUN)) {
    const { data: t } = await supabase
      .from("tasks")
      .select("id, title, period_label, due_date, client_id, gstin, clients(name, contact_person, email, gstins), compliance_types(name), firms(name, email)")
      .eq("id", row.task_id)
      .maybeSingle<TaskRow>();
    const to = t?.clients?.email?.trim();
    if (!t || !to || !isEmail(to)) continue;

    const { data: docs } = await supabase
      .from("task_documents")
      .select("document_name")
      .eq("task_id", t.id)
      .eq("is_deleted", false)
      .eq("received", false)
      .order("created_at")
      .returns<{ document_name: string }[]>();

    const tpl = await templateFor(row);
    const data = {
      client_name: t.clients?.name ?? "",
      contact_person: t.clients?.contact_person,
      compliance: complianceForMessage(t.compliance_types?.name ?? null, t.gstin, t.clients?.gstins ?? []),
      period: t.period_label,
      gstin: t.gstin,
      due_date: t.due_date,
      documents: (docs ?? []).map((d) => d.document_name),
      task_title: t.title,
      firm_name: t.firms?.name ?? "",
    };
    const subject = renderTemplate(tpl.subject || "Reminder: {task_title}", data, tpl.language);
    const text = renderTemplate(tpl.body, data, tpl.language);
    const res = await sendEmail({ audience: "client", to, subject, text, replyTo: t.firms?.email, fromName: t.firms?.name });
    if (!res.ok) {
      failed++;
      continue;
    }
    const next = addDays(today, row.days);
    await supabase.from("follow_ups").insert({
      firm_id: row.firm_id,
      task_id: t.id,
      client_id: t.client_id,
      channel: "email",
      message: text,
      sent_by: null,
      sent_to: res.sentTo !== to ? `${to} (test mode: went to ${res.sentTo})` : to,
      next_follow_up_on: next,
    });
    await supabase.from("tasks").update({ next_follow_up_on: next }).eq("id", t.id).eq("status", "waiting_on_client");
    sent++;
  }
  return { sent, failed, skipped: false, error: null };
}
