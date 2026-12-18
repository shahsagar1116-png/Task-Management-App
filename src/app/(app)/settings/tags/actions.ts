"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession, can } from "@/lib/session";
import { TAG_MAX_LENGTH, cleanTag } from "@/lib/clients";

export type TagState = { error?: string; ok?: string; n?: number };

const UUID = /^[0-9a-f-]{36}$/i;
const plural = (k: number) => `${k} client${k === 1 ? "" : "s"}`;

function refresh() {
  revalidatePath("/settings/tags");
  revalidatePath("/clients");
}

function dbMessage(message: string) {
  if (/client_tag_list_firm_name_uniq|duplicate/i.test(message)) return "A tag with this name is already in the list.";
  if (/row-level security/i.test(message)) return "Your role is not allowed to change tags.";
  return message;
}

/** Add one or more tags to the list (several can be typed with commas). */
export async function addTags(prev: TagState, fd: FormData): Promise<TagState> {
  const n = (prev.n ?? 0) + 1;
  const session = await getSession();
  if (!session || !can(session, "clients_edit")) return { error: "Your role is not allowed to change tags.", n };

  const names: string[] = [];
  for (const raw of String(fd.get("names") ?? "").split(/[,;\n]+/)) {
    const t = cleanTag(raw);
    if (!t) continue;
    if (t.length > TAG_MAX_LENGTH) return { error: `"${t}" is longer than ${TAG_MAX_LENGTH} characters.`, n };
    if (!names.some((x) => x.toLowerCase() === t.toLowerCase())) names.push(t);
  }
  if (!names.length) return { error: "Type a tag name.", n };

  const supabase = await createClient();
  const { data: existing } = await supabase.from("client_tag_list").select("name").eq("is_deleted", false);
  const have = new Set((existing ?? []).map((r) => r.name.toLowerCase()));
  const fresh = names.filter((t) => !have.has(t.toLowerCase()));
  if (!fresh.length) return { error: names.length === 1 ? `"${names[0]}" is already in the list.` : "These tags are already in the list.", n };

  const { error } = await supabase.from("client_tag_list").insert(fresh.map((name) => ({ name })));
  if (error) return { error: dbMessage(error.message), n };
  refresh();
  const skipped = names.length - fresh.length;
  return { ok: `Added ${fresh.map((t) => `“${t}”`).join(", ")}${skipped ? ` (${skipped} already in the list)` : ""}.`, n };
}

/** Rename a tag; every client with it gets the new name. */
export async function renameTag(prev: TagState, fd: FormData): Promise<TagState> {
  const n = (prev.n ?? 0) + 1;
  const session = await getSession();
  if (!session || !can(session, "clients_edit")) return { error: "Your role is not allowed to change tags.", n };
  const id = String(fd.get("id") ?? "");
  const name = cleanTag(String(fd.get("name") ?? ""));
  if (!UUID.test(id)) return { error: "This tag could not be found.", n };
  if (!name) return { error: "Type the tag name.", n };
  if (name.length > TAG_MAX_LENGTH) return { error: `A tag can be at most ${TAG_MAX_LENGTH} characters.`, n };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rename_client_tag", { p_id: id, p_name: name });
  if (error) return { error: dbMessage(error.message), n };
  refresh();
  return { ok: `Renamed to “${name}”${Number(data) ? ` on ${plural(Number(data))}` : ""}.`, n };
}

/** Remove a tag from the list and from every client that has it. */
export async function removeTag(prev: TagState, fd: FormData): Promise<TagState> {
  const n = (prev.n ?? 0) + 1;
  const session = await getSession();
  if (!session || !can(session, "clients_edit")) return { error: "Your role is not allowed to change tags.", n };
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return { error: "This tag could not be found.", n };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("remove_client_tag", { p_id: id });
  if (error) return { error: dbMessage(error.message), n };
  refresh();
  return { ok: `Tag removed${Number(data) ? ` from ${plural(Number(data))}` : ""}.`, n };
}
