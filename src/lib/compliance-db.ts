import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  COMPLIANCE_TYPE_COLUMNS,
  calendarForFy,
  defaultFillYears,
  todayIst,
  type ComplianceType,
} from "@/lib/compliance";
import { fetchAll } from "@/lib/supabase/fetch-all";

/** Compliance types of the signed-in user's firm (RLS limits them), by category then code. */
export async function listComplianceTypes(supabase: SupabaseClient, opts: { includeDeleted?: boolean } = {}) {
  let q = supabase.from("compliance_types").select(COMPLIANCE_TYPE_COLUMNS);
  if (!opts.includeDeleted) q = q.eq("is_deleted", false);
  const { data, error } = await q.order("category").order("code").returns<ComplianceType[]>();
  return { types: data ?? [], error: error?.message ?? null };
}

/** Periods extended to today or later, per compliance type id (for defaultStartPeriod). */
export async function openExtensions(supabase: SupabaseClient): Promise<Map<string, Set<string>>> {
  const { data } = await supabase
    .from("due_dates")
    .select("compliance_type_id, period_label")
    .eq("is_deleted", false)
    .gte("extended_due_date", todayIst())
    .returns<{ compliance_type_id: string; period_label: string }[]>();
  const out = new Map<string, Set<string>>();
  for (const r of data ?? []) {
    out.set(r.compliance_type_id, (out.get(r.compliance_type_id) ?? new Set()).add(r.period_label));
  }
  return out;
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
  const wanted = opts.types
    .filter((t) => !t.is_deleted && t.frequency !== "one-time")
    .flatMap((t) =>
      years.flatMap((y) => calendarForFy(t, y)).map((r) => ({ ...r, firm_id: opts.firmId, compliance_type_id: t.id })),
    );
  if (!wanted.length) return { added: 0, error: null };

  // One read of what is already there and one insert, instead of two queries per
  // compliance type one after another (that made "Generate tasks" slow).
  const typeIds = [...new Set(wanted.map((r) => r.compliance_type_id))];
  const labels = [...new Set(wanted.map((r) => r.period_label))];
  const { data: existing, error } = await fetchAll<{ compliance_type_id: string; period_label: string }>(() =>
    supabase
      .from("due_dates")
      .select("compliance_type_id, period_label")
      .eq("is_deleted", false)
      .in("compliance_type_id", typeIds)
      .in("period_label", labels)
      .order("id"),
  );
  if (error) return { added: 0, error: error.message };
  const have = new Set(existing.map((r) => `${r.compliance_type_id}|${r.period_label}`));
  const missing = wanted.filter((r) => !have.has(`${r.compliance_type_id}|${r.period_label}`));
  if (!missing.length) return { added: 0, error: null };
  const { error: insErr } = await supabase.from("due_dates").insert(missing);
  if (insErr) return { added: 0, error: insErr.message };
  return { added: missing.length, error: null };
}

// ---------- Recurring task engine (Phase 5) ---------------------------------

/** How far ahead the engine looks: tasks due in the next 30 days (spec R2). */
export const GENERATE_DAYS_AHEAD = 30;

export type GeneratedTask = {
  task_id: string | null;
  firm_id: string;
  client_id: string;
  client_name: string;
  compliance_type_id: string;
  period_label: string;
  title: string;
  assigned_to: string | null;
  assignee_name: string | null;
  due_date: string;
};

/**
 * Lists (preview) or creates the recurring tasks due in the next 30 days.
 * The database function does the work, so a task is never created twice
 * (0007_phase5_recurring.sql). Signed in: the user's firm (partner or
 * manager only). With the secret key: every firm.
 */
export async function generateTasks(
  supabase: SupabaseClient,
  opts: { preview: boolean },
): Promise<{ tasks: GeneratedTask[]; count: number; error: string | null }> {
  // `count` is the real number; `tasks` holds at most the first 1,000 (Supabase's limit per request).
  const { data, count, error } = await supabase
    .rpc("generate_recurring_tasks", { p_preview: opts.preview, p_days: GENERATE_DAYS_AHEAD }, { count: "exact" });
  const tasks = (data as GeneratedTask[] | null) ?? [];
  return { tasks, count: count ?? tasks.length, error: error?.message ?? null };
}
