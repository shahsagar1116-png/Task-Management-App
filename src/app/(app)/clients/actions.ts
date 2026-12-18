"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession, can } from "@/lib/session";
import type { Permission } from "@/lib/permissions";
import { checkClient, clientDbError, nextClientCode, type ClientInput } from "@/lib/clients";
import { cleanGstinInfo } from "@/lib/gst";
import { firmCodeFormat, firmStaff } from "./query";

export type FormState = { errors?: string[]; warnings?: string[]; values?: ClientInput };

const FIELDS: (keyof ClientInput)[] = [
  "client_code", "name", "type", "pan", "gstins", "gstin_info", "tan", "cin_llpin", "contact_person",
  "mobile", "whatsapp_number", "email", "group_name", "staff", "remarks", "active",
];

async function editorSession(perm: Permission) {
  const session = await getSession();
  return session && can(session, perm) ? session : null;
}

/** Add (no id) or edit (with id) a client. Partners and managers only. */
export async function saveClient(_prev: FormState, formData: FormData): Promise<FormState> {
  const values: ClientInput = {};
  for (const k of FIELDS) values[k] = String(formData.get(k) ?? "");
  values.active = formData.get("active") === "on" ? "yes" : "no";
  const id = String(formData.get("id") ?? "");
  // Warnings only stop the first save; saving again means "I have checked".
  const warningsSeen = formData.get("warnings_seen") === "1";

  const session = await editorSession("clients_edit");
  if (!session) return { errors: ["Your role is not allowed to add or edit clients."], values };

  const staff = await firmStaff();
  const { record: checked, errors, warnings } = checkClient(values, staff);
  if (errors.length) return { errors, values };
  const record = { ...checked, gstin_info: cleanGstinInfo(values.gstin_info, checked.gstins) };
  if (warnings.length && !warningsSeen) return { warnings, values };

  const supabase = await createClient();

  // Client codes must be unique; give the next number when left blank.
  if (!record.client_code && !id) {
    const format = await firmCodeFormat();
    const { data } = await supabase
      .from("clients")
      .select("client_code")
      .eq("is_deleted", false)
      .ilike("client_code", `${format.prefix.replace(/[%_\\]/g, "\\$&")}%`);
    record.client_code = nextClientCode((data ?? []).map((r) => r.client_code), format)();
  }
  if (record.client_code) {
    let dup = supabase.from("clients").select("id, name").eq("is_deleted", false).ilike("client_code", record.client_code);
    if (id) dup = dup.neq("id", id);
    const { data } = await dup.limit(1);
    if (data?.length) return { errors: [`Client code ${record.client_code} is already used by ${data[0].name}.`], values };
  }

  let savedId = id;
  if (id) {
    const { data, error } = await supabase.from("clients").update(record).eq("id", id).select("id");
    if (error) return { errors: [clientDbError(error.message)], values };
    if (!data?.length) return { errors: ["This client could not be found."], values };
  } else {
    const { data, error } = await supabase
      .from("clients")
      .insert({ ...record, firm_id: session.user.firm_id })
      .select("id")
      .single();
    if (error) return { errors: [clientDbError(error.message)], values };
    savedId = data.id;
  }

  revalidatePath("/clients");
  redirect(`/clients/${savedId}?saved=1`);
}

/** Soft delete or restore a client. Partner only (the database checks this too). */
export async function setClientDeleted(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session || !can(session, "clients_archive")) return;
  const id = String(formData.get("id") ?? "");
  const deleted = formData.get("deleted") === "true";
  const supabase = await createClient();
  await supabase.from("clients").update({ is_deleted: deleted }).eq("id", id);
  revalidatePath("/clients");
  redirect(deleted ? "/clients?deleted=1" : `/clients/${id}`);
}
