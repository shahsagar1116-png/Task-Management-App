"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession, can } from "@/lib/session";
import { isLanguage, unknownFields } from "@/lib/followups";

export type TemplateState = { error?: string; ok?: string; n?: number };

const UUID = /^[0-9a-f-]{36}$/i;

/** Add or edit a follow-up message template (partner / manager; the database checks this too). */
export async function saveTemplate(prev: TemplateState, fd: FormData): Promise<TemplateState> {
  const session = await getSession();
  if (!session || !can(session, "templates_edit")) return { error: "Your role is not allowed to edit templates." };

  const id = String(fd.get("id") ?? "");
  const name = String(fd.get("name") ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
  const language = String(fd.get("language") ?? "en");
  const subject = String(fd.get("subject") ?? "").trim().slice(0, 300);
  const body = String(fd.get("body") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 5000);
  const active = fd.get("active") === "on";

  if (!name) return { error: "Give the template a name." };
  if (!isLanguage(language)) return { error: "Choose English or Gujarati." };
  if (!body) return { error: "Write the message." };
  const unknown = unknownFields(`${subject} ${body}`);
  if (unknown.length)
    return { error: `The app does not know these fields: ${unknown.map((u) => `{${u}}`).join(", ")}. Use the fields listed above.` };

  const supabase = await createClient();
  const row = { name, language, subject, body, active };
  const { error } =
    id && UUID.test(id)
      ? await supabase.from("message_templates").update(row).eq("id", id)
      : await supabase.from("message_templates").insert(row);
  if (error) {
    if (/message_templates_firm_name_uniq|duplicate/i.test(error.message)) return { error: "Another template already has this name." };
    if (/message_templates/i.test(error.message) && /does not exist|schema cache/i.test(error.message))
      return { error: "The database update for follow-ups (0009) has not been run yet." };
    return { error: `Could not save: ${error.message}` };
  }
  revalidatePath("/settings/templates");
  return { ok: id ? "Template saved." : "Template added.", n: (prev.n ?? 0) + 1 };
}
