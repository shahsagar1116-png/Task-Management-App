import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FALLBACK_TEMPLATE, type Template } from "@/lib/followups";

export const TEMPLATE_COLUMNS = "id, name, language, subject, body, active";

/** The firm's message templates (RLS limits them to the signed-in user's firm), by name. */
export async function listTemplates(
  supabase: SupabaseClient,
  opts: { activeOnly?: boolean; firmId?: string } = {},
): Promise<{ templates: Template[]; error: string | null }> {
  let q = supabase.from("message_templates").select(TEMPLATE_COLUMNS).eq("is_deleted", false);
  if (opts.activeOnly) q = q.eq("active", true);
  if (opts.firmId) q = q.eq("firm_id", opts.firmId);
  const { data, error } = await q.order("name").returns<Template[]>();
  return { templates: data ?? [], error: error?.message ?? null };
}

/** Active templates, or the built-in one if the firm has none (e.g. before the 0009 update). */
export async function templatesForSending(supabase: SupabaseClient): Promise<Template[]> {
  const { templates } = await listTemplates(supabase, { activeOnly: true });
  return templates.length ? templates : [FALLBACK_TEMPLATE];
}
