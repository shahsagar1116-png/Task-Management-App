"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { sampleCode } from "@/lib/clients";

export type CodeFormatState = { error?: string; message?: string };

/** Partner only (the database checks this too): how new client codes look. */
export async function saveCodeFormat(_prev: CodeFormatState, formData: FormData): Promise<CodeFormatState> {
  const session = await getSession();
  if (session?.user.role !== "partner") return { error: "Only a partner can change firm settings." };

  const prefix = String(formData.get("prefix") ?? "").replace(/\s+/g, "").toUpperCase();
  const digits = Number(formData.get("digits"));
  if (!/^[A-Z0-9/-]{0,10}$/.test(prefix))
    return { error: "Prefix can have up to 10 letters, numbers, / or -, e.g. SBS." };
  if (!Number.isInteger(digits) || digits < 1 || digits > 8) return { error: "Choose how many digits the number has." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("firms")
    .update({ client_code_prefix: prefix, client_code_digits: digits })
    .eq("id", session.user.firm_id)
    .select("id");
  if (error) return { error: `Could not save: ${error.message}` };
  if (!data?.length) return { error: "Could not save. Has the database update (0004) been run?" };

  revalidatePath("/settings/firm");
  return { message: `Saved. New clients will get codes like ${sampleCode({ prefix, digits })}.` };
}

export type ReminderState = { error?: string; message?: string };

/** Partner only: automatic email reminders while a task is Waiting on client (spec F7). */
export async function saveReminderSettings(_prev: ReminderState, formData: FormData): Promise<ReminderState> {
  const session = await getSession();
  if (session?.user.role !== "partner") return { error: "Only a partner can change firm settings." };

  const enabled = formData.get("enabled") === "on";
  const days = Number(formData.get("days"));
  const templateId = String(formData.get("template_id") ?? "");
  if (!Number.isInteger(days) || days < 1 || days > 30) return { error: "Choose every how many days (1 to 30)." };

  const supabase = await createClient();
  if (templateId) {
    const { data: t } = await supabase.from("message_templates").select("id").eq("id", templateId).eq("is_deleted", false).maybeSingle();
    if (!t) return { error: "Choose a template from the list." };
  } else if (enabled) {
    return { error: "Choose the message template for reminders." };
  }

  const { data, error } = await supabase
    .from("firms")
    .update({ auto_reminder_enabled: enabled, auto_reminder_days: days, auto_reminder_template_id: templateId || null })
    .eq("id", session.user.firm_id)
    .select("id");
  if (error) return { error: `Could not save: ${error.message}` };
  if (!data?.length) return { error: "Could not save." };

  revalidatePath("/settings/firm");
  return {
    message: enabled
      ? `Saved. Every morning, clients of tasks waiting on them get an email reminder when there has been no follow-up for ${days} day${days === 1 ? "" : "s"}.`
      : "Saved. Automatic reminders are off.",
  };
}
