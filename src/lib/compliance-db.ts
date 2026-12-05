import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  COMPLIANCE_TYPE_COLUMNS,
  calendarForFy,
  defaultFillYears,
  type ComplianceType,
} from "@/lib/compliance";

/** Compliance types of the signed-in user's firm (RLS limits them), by category then code. */
export async function listComplianceTypes(supabase: SupabaseClient, opts: { includeDeleted?: boolean } = {}) {
  let q = supabase.from("compliance_types").select(COMPLIANCE_TYPE_COLUMNS);
  if (!opts.includeDeleted) q = q.eq("is_deleted", false);
  const { data, error } = await q.order("category").order("code").returns<ComplianceType[]>();
  return { types: data ?? [], error: error?.message ?? null };
}

/**
 * Adds the default due dates for the given financial years, for every
 * compliance type with a due rule. Dates already in the calendar (including
 * ones edited by hand) are never changed. Returns how many were added.
 * The Phase 5 daily job calls this too.
 */
export async function fillCalendar(
  supabase: SupabaseClient,
  opts: { firmId: string; types: ComplianceType[]; years?: number[] },
): Promise<{ added: number; error: string | null }> {
  const years = opts.years ?? defaultFillYears();
  let added = 0;
  for (const t of opts.types) {
    if (t.is_deleted || t.frequency === "one-time") continue;
    const rows = years.flatMap((y) => calendarForFy(t, y));
    if (!rows.length) continue;
    const { data: existing, error } = await supabase
      .from("due_dates")
      .select("period_label")
      .eq("compliance_type_id", t.id)
      .eq("is_deleted", false)
      .in("period_label", rows.map((r) => r.period_label))
      .returns<{ period_label: string }[]>();
    if (error) return { added, error: error.message };
    const have = new Set((existing ?? []).map((r) => r.period_label));
    const missing = rows
      .filter((r) => !have.has(r.period_label))
      .map((r) => ({ ...r, firm_id: opts.firmId, compliance_type_id: t.id }));
    if (!missing.length) continue;
    const { error: insErr } = await supabase.from("due_dates").insert(missing);
    if (insErr) return { added, error: insErr.message };
    added += missing.length;
  }
  return { added, error: null };
}
