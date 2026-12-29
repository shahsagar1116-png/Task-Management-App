"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { getSession, can } from "@/lib/session";
import type { Permission } from "@/lib/permissions";
import { checkClient, cleanTag, clientDbError, matchTagSpelling, nextClientCode, TAG_MAX_LENGTH, type ClientInput } from "@/lib/clients";
import { cleanGstinInfo } from "@/lib/gst";
import { firmCodeFormat, firmStaff, firmTags } from "./query";

export type FormState = { errors?: string[]; warnings?: string[]; values?: ClientInput };

const FIELDS: (keyof ClientInput)[] = [
  "client_code", "name", "type", "pan", "gstins", "gstin_info", "tan", "cin_llpin", "contact_person",
  "mobile", "whatsapp_number", "email", "staff", "reviewer", "remarks", "tags", "active",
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

  const [staff, tags] = await Promise.all([firmStaff(), firmTags()]);
  const { record: checked, errors, warnings } = checkClient(values, staff);
  if (errors.length) return { errors, values };
  const record = {
    ...checked,
    gstin_info: cleanGstinInfo(values.gstin_info, checked.gstins),
    tags: matchTagSpelling(checked.tags, tags.map((t) => t.tag)),
  };
  if (warnings.length && !warningsSeen) return { warnings, values };

  const supabase = await createClient();

  // Client codes must be unique; give the next number when left blank.
  if (!record.client_code && !id) {
    const format = await firmCodeFormat();
    // Archived clients count too, so their number is still free when they come back.
    const { data } = await fetchAll<{ client_code: string }>(() =>
      supabase
        .from("clients")
        .select("client_code")
        .ilike("client_code", `${format.prefix.replace(/[%_\\]/g, "\\$&")}%`)
        .order("id"),
    );
    record.client_code = nextClientCode(data.map((r) => r.client_code), format)();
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
  const { error } = await supabase.from("clients").update({ is_deleted: deleted }).eq("id", id);
  if (error) {
    const why = /clients_firm_code_uniq/.test(error.message)
      ? "Another client now has the same client code. Change that client's code first, then unarchive this one."
      : clientDbError(error.message);
    redirect(`/clients/${id}?error=${encodeURIComponent(why)}`);
  }
  revalidatePath("/clients");
  redirect(deleted ? "/clients?deleted=1" : `/clients/${id}`);
}

export type TagBulkState = { error?: string; done?: string; n?: number };

/** Add or remove one tag on the ticked clients (client list). */
export async function bulkTag(prev: TagBulkState, formData: FormData): Promise<TagBulkState> {
  const n = (prev.n ?? 0) + 1;
  const session = await editorSession("clients_edit");
  if (!session) return { error: "Your role is not allowed to change clients.", n };
  const ids = formData.getAll("client").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  const add = formData.get("mode") !== "remove";
  let tag = cleanTag(String(formData.get("tag") ?? ""));
  if (!ids.length) return { error: "Tick at least one client.", n };
  if (!tag) return { error: "Type or choose a tag.", n };
  if (tag.length > TAG_MAX_LENGTH) return { error: `A tag can be at most ${TAG_MAX_LENGTH} characters.`, n };
  const existing = await firmTags();
  tag = matchTagSpelling([tag], existing.map((t) => t.tag))[0];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_client_tag", { p_clients: ids, p_tag: tag, p_add: add });
  if (error) return { error: clientDbError(error.message), n };
  revalidatePath("/clients");
  const changed = Number(data ?? 0);
  const word = (k: number) => `${k} client${k === 1 ? "" : "s"}`;
  const skipped = ids.length - changed;
  return {
    done: add
      ? `Tag “${tag}” added to ${word(changed)}${skipped ? ` (${word(skipped)} already had it)` : ""}.`
      : `Tag “${tag}” removed from ${word(changed)}${skipped ? ` (${word(skipped)} did not have it)` : ""}.`,
    n,
  };
}
