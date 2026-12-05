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
