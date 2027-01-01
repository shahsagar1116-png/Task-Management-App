"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession, can } from "@/lib/session";
import type { Permission } from "@/lib/permissions";
import {
  COMPLIANCE_TYPE_COLUMNS,
  calendarForFy,
  checkMappingPeriods,
  checkTypeInput,
  fyStartYear,
  todayIst,
  type ComplianceType,
  type TypeInput,
} from "@/lib/compliance";
import { fillCalendar } from "@/lib/compliance-db";
import { gstFitsClient, type GstinInfo } from "@/lib/gst";
import { parseSteps } from "@/lib/steps";
import { canReview } from "@/lib/reviewers";
import type { Role } from "@/lib/roles";

async function editorSession(perm: Permission) {
  const session = await getSession();
  return session && can(session, perm) ? session : null;
}

const UUID = /^[0-9a-f-]{36}$/i;

// ---------- Compliance types (S4, S5) ---------------------------------------

export type TypeFormState = { errors?: string[]; values?: TypeInput };

const TYPE_FIELDS: (keyof TypeInput)[] = [
  "code", "name", "category", "frequency", "annual_label", "rule_day", "rule_months",
  "exc_month", "exc_day", "exc_months", "skip_quarter_end", "checklist", "requires_ack", "steps",
];

/** Add (no id) or edit (with id) a compliance type. Partners and managers only. */
export async function saveComplianceType(_prev: TypeFormState, formData: FormData): Promise<TypeFormState> {
  const values: TypeInput = {};
  for (const k of TYPE_FIELDS) values[k] = String(formData.get(k) ?? "");
  const id = String(formData.get("id") ?? "");
  const recalc = formData.get("recalc") === "on";

  const session = await editorSession("compliance_setup");
  if (!session) return { errors: ["Your role is not allowed to change compliance types."], values };

  const { record, errors } = checkTypeInput(values);
  const { steps, errors: stepErrors } = parseSteps(values.steps);
  errors.push(...stepErrors);
  if (errors.length) return { errors, values };

  const supabase = await createClient();
  let dup = supabase.from("compliance_types").select("id").eq("is_deleted", false).eq("code", record.code);
  if (id) dup = dup.neq("id", id);
  const { data: dupRows } = await dup.limit(1);
  if (dupRows?.length) return { errors: [`Code ${record.code} is already used.`], values };

  let saved: ComplianceType;
  if (id) {
    const { data: old } = await supabase.from("compliance_types").select("frequency").eq("id", id).maybeSingle();
    if (!old) return { errors: ["This compliance type could not be found."], values };
    // Changing frequency would break the period labels of existing dates and tasks.
    if (old.frequency !== record.frequency) {
      const { count } = await supabase
        .from("due_dates")
        .select("id", { count: "exact", head: true })
        .eq("compliance_type_id", id)
        .eq("is_deleted", false);
      if (count)
        return {
          errors: ["The frequency cannot be changed once the calendar has dates. Add a new compliance type instead."],
          values,
        };
    }
    const { data, error } = await supabase
      .from("compliance_types")
      .update(record)
      .eq("id", id)
      .select(COMPLIANCE_TYPE_COLUMNS)
      .single<ComplianceType>();
    if (error) return { errors: [error.message], values };
    saved = data;
  } else {
    const { data, error } = await supabase
      .from("compliance_types")
      .insert({ ...record, firm_id: session.user.firm_id })
      .select(COMPLIANCE_TYPE_COLUMNS)
      .single<ComplianceType>();
    if (error) return { errors: [error.message], values };
    saved = data;
  }

  // Work steps, in the same order as on the screen.
  const { data: stepTasks, error: stepsError } = await supabase.rpc("save_compliance_steps", {
    p_type: saved.id,
    p_steps: steps,
    p_tasks: !!id && formData.get("steps_tasks") === "on",
  });
  if (stepsError) {
    revalidatePath("/compliances");
    const open = id ? "" : " Open it from the Compliance types list to add them.";
    return { errors: [`The compliance was saved, but not its work steps: ${stepsError.message}.${open}`], values };
  }

  // Recalculate upcoming dates that were not extended, if asked (edit only).
  let recalculated = 0;
  if (id && recalc && saved.default_due_rule) {
    const today = todayIst();
    const fy = fyStartYear(today);
    const wanted = new Map(
      [fy - 1, fy, fy + 1, fy + 2].flatMap((y) => calendarForFy(saved, y)).map((r) => [r.period_label, r.due_date]),
    );
    const { data: rows } = await supabase
      .from("due_dates")
      .select("id, period_label, due_date, notes")
      .eq("compliance_type_id", id)
      .eq("is_deleted", false)
      .is("extended_due_date", null)
      .gte("due_date", today)
      .returns<{ id: string; period_label: string; due_date: string; notes: string | null }[]>();
    for (const r of rows ?? []) {
      const due = wanted.get(r.period_label);
      if (due && due >= today && due !== r.due_date) {
        const { error } = await supabase.rpc("save_due_date", {
          p_id: r.id,
          p_due_date: due,
          p_extended_due_date: null,
          p_notes: r.notes,
        });
        if (!error) recalculated++;
      }
    }
  }

  // Add the default dates for any periods not in the calendar yet.
  const { added } = await fillCalendar(supabase, { firmId: session.user.firm_id, types: [saved] });

  revalidatePath("/compliances");
  revalidatePath("/due-dates");
  redirect(`/compliances?saved=${encodeURIComponent(saved.code)}&added=${added}&recalc=${recalculated}&tasks=${stepTasks ?? 0}`);
}

// ---------- Mapping on the client page (M1, M3) ------------------------------

export type MappingFormState = { errors?: string[]; saved?: number; tasks?: number; stepTasks?: number };

/** Saves which compliances apply to one client, who does and reviews each, and from / to which period. */
export async function saveClientMappings(_prev: MappingFormState, formData: FormData): Promise<MappingFormState> {
  const session = await editorSession("compliance_mapping");
  if (!session) return { errors: ["Your role is not allowed to change compliance mapping."] };
  const clientId = String(formData.get("client_id") ?? "");
  if (!UUID.test(clientId)) return { errors: ["Client not found."] };

  const supabase = await createClient();
  const [{ data: types }, { data: existing }, { data: users }, { data: client }] = await Promise.all([
    supabase.from("compliance_types").select(COMPLIANCE_TYPE_COLUMNS).eq("is_deleted", false).returns<ComplianceType[]>(),
    supabase
      .from("client_compliances")
      .select("id, compliance_type_id, assigned_to, reviewer_id, start_period, end_period, active, gstins, steps_off, steps_extra")
      .eq("client_id", clientId)
      .eq("is_deleted", false)
      .returns<
        {
          id: string;
          compliance_type_id: string;
          assigned_to: string | null;
          reviewer_id: string | null;
          start_period: string | null;
          end_period: string | null;
          active: boolean;
          gstins: string[];
          steps_off: string[];
          steps_extra: string[];
        }[]
      >(),
    supabase.from("users").select("id, role, active").eq("is_deleted", false).returns<{ id: string; role: Role; active: boolean }[]>(),
    supabase.from("clients").select("gstins").eq("id", clientId).maybeSingle<{ gstins: string[] }>(),
  ]);
  const clientGstins = client?.gstins ?? [];
  const userIds = new Set((users ?? []).map((u) => u.id));
  const reviewerIds = new Set((users ?? []).filter(canReview).map((u) => u.id));
  const byType = new Map((existing ?? []).map((m) => [m.compliance_type_id, m]));

  const errors: string[] = [];
  const writes: { id?: string; row: Record<string, unknown> }[] = [];
  const newSteps: string[] = []; // compliances whose steps change for this client
  const newReviewer = new Map<string | null, string[]>(); // reviewer -> compliances that change to them
  for (const t of types ?? []) {
    if (t.frequency === "one-time") continue;
    const on = formData.get(`on_${t.id}`) === "on";
    const cur = byType.get(t.id);
    if (!on) {
      if (cur?.active) writes.push({ id: cur.id, row: { active: false } });
      continue;
    }
    const staff = String(formData.get(`staff_${t.id}`) ?? "");
    const reviewer = String(formData.get(`reviewer_${t.id}`) ?? "");
    const start = String(formData.get(`start_${t.id}`) ?? "").trim();
    const end = String(formData.get(`end_${t.id}`) ?? "").trim();
    const err = checkMappingPeriods(t, start, end);
    if (err) {
      errors.push(err);
      continue;
    }
    // GSTINs: asked only for GST returns of a client with more than one;
    // with one, it is that GSTIN.
    let gstins: string[] | undefined;
    if (t.category === "GST" && clientGstins.length === 1) gstins = clientGstins;
    if (t.category === "GST" && clientGstins.length > 1) {
      const picked = formData.getAll(`gstin_${t.id}`).map(String);
      gstins = clientGstins.filter((g) => picked.includes(g));
      if (!gstins.length) {
        errors.push(`${t.name}: tick at least one GSTIN, or untick the compliance.`);
        continue;
      }
    }
    // Work steps: standard ones left out for this client, and its own extra ones.
    // Only sent for compliances that have steps.
    let steps: { steps_off: string[]; steps_extra: string[] } | undefined;
    const listed = formData.getAll(`steplist_${t.id}`).map(String).filter((s) => UUID.test(s));
    if (formData.has(`stepextra_${t.id}`)) {
      const ticked = new Set(formData.getAll(`step_${t.id}`).map(String));
      const extra = parseSteps(String(formData.get(`stepextra_${t.id}`)), 20);
      if (extra.errors.length) {
        errors.push(...extra.errors.map((e) => `${t.name}: ${e}`));
        continue;
      }
      steps = { steps_off: listed.filter((s) => !ticked.has(s)), steps_extra: extra.steps.map((s) => s.name) };
    }
    const sameSteps =
      !steps ||
      (steps.steps_off.join() === listed.filter((s) => cur?.steps_off.includes(s)).join() &&
        JSON.stringify(steps.steps_extra) === JSON.stringify(cur?.steps_extra ?? []));
    const row = {
      assigned_to: staff && userIds.has(staff) ? staff : null,
      reviewer_id: reviewerIds.has(reviewer) ? reviewer : null, // blank = the client's reviewer
      start_period: start,
      end_period: end || null,
      active: true,
      ...(gstins ? { gstins } : {}),
      ...(steps ?? {}),
    };
    if (
      cur &&
      cur.active &&
      cur.assigned_to === row.assigned_to &&
      cur.reviewer_id === row.reviewer_id &&
      cur.start_period === row.start_period &&
      cur.end_period === row.end_period &&
      (!gstins || gstins.join() === cur.gstins.join()) &&
      sameSteps
    )
      continue;
    if (!sameSteps) newSteps.push(t.id);
    if ((cur?.reviewer_id ?? null) !== row.reviewer_id)
      newReviewer.set(row.reviewer_id, [...(newReviewer.get(row.reviewer_id) ?? []), t.id]);
    writes.push(cur ? { id: cur.id, row } : { row: { ...row, client_id: clientId, compliance_type_id: t.id, firm_id: session.user.firm_id } });
  }
  if (errors.length) return { errors };

  for (const w of writes) {
    const { error } = w.id
      ? await supabase.from("client_compliances").update(w.row).eq("id", w.id)
      : await supabase.from("client_compliances").insert(w.row);
    if (error) return { errors: [error.message] };
  }
  // Tasks already created follow the new reviewer, if asked.
  let tasks = 0;
  if (formData.get("reviewer_tasks") === "on" && can(session, "tasks_assign")) {
    for (const [reviewer, typeIds] of newReviewer) {
      const { data, error } = await supabase.rpc("set_reviewers", {
        p_clients: [clientId],
        p_types: typeIds,
        p_reviewer: reviewer,
        p_tasks: true,
      });
      if (error) return { errors: [`The compliances were saved, but the open tasks were not changed: ${error.message}`] };
      tasks += (data as { tasks: number }).tasks;
    }
  }
  let stepTasks = 0;
  if (formData.get("steps_tasks") === "on") {
    for (const typeId of newSteps) {
      const { data, error } = await supabase.rpc("sync_client_steps", { p_client: clientId, p_type: typeId });
      if (error) return { errors: [`The compliances were saved, but the steps on open tasks were not changed: ${error.message}`] };
      stepTasks += Number(data);
    }
  }
  if (tasks || stepTasks) revalidatePath("/tasks");
  revalidatePath(`/clients/${clientId}`);
  return { saved: writes.length, tasks, stepTasks };
}

// ---------- Bulk mapping (M2) -------------------------------------------------

export type BulkFormState = { errors?: string[] };

/** Applies one compliance to many clients in one step. */
export async function bulkMap(_prev: BulkFormState, formData: FormData): Promise<BulkFormState> {
  const session = await editorSession("compliance_mapping");
  if (!session) return { errors: ["Your role is not allowed to change compliance mapping."] };
  const typeId = String(formData.get("type") ?? "");
  const assign = String(formData.get("assign") ?? "default"); // "default" or a user id
  const reviewerChoice = String(formData.get("reviewer") ?? "keep"); // "keep", "client" or a user id
  const start = String(formData.get("start") ?? "").trim();
  const end = String(formData.get("end") ?? "").trim();
  const clientIds = [...new Set(formData.getAll("client").map(String).filter((c) => UUID.test(c)))];
  if (!clientIds.length) return { errors: ["Tick at least one client."] };

  const supabase = await createClient();
  const { data: t } = await supabase
    .from("compliance_types")
    .select(COMPLIANCE_TYPE_COLUMNS)
    .eq("id", typeId)
    .eq("is_deleted", false)
    .maybeSingle<ComplianceType>();
  if (!t) return { errors: ["Choose a compliance."] };
  const err = checkMappingPeriods(t, start, end);
  if (err) return { errors: [err] };

  let fixedStaff: string | null = null;
  if (assign !== "default") {
    const { data: u } = await supabase.from("users").select("id").eq("id", assign).eq("is_deleted", false).maybeSingle();
    if (!u) return { errors: ["Choose who will do this work."] };
    fixedStaff = u.id;
  }

  let reviewer: { reviewer_id?: string | null } = {}; // "keep": left as it is
  if (reviewerChoice === "client") reviewer = { reviewer_id: null };
  else if (reviewerChoice !== "keep") {
    const { data: u } = await supabase
      .from("users")
      .select("id, role, active")
      .eq("id", reviewerChoice)
      .eq("is_deleted", false)
      .maybeSingle<{ id: string; role: Role; active: boolean }>();
    if (!u || !canReview(u)) return { errors: ["Choose a partner or manager as the reviewer."] };
    reviewer = { reviewer_id: u.id };
  }

  // Read in chunks to keep each request's address short.
  type BulkRow = { id: string; default_staff_id: string | null; gstins: string[]; gstin_info: GstinInfo | null };
  const clients: BulkRow[] = [];
  const existing: { id: string; client_id: string; active: boolean }[] = [];
  for (let i = 0; i < clientIds.length; i += 200) {
    const part = clientIds.slice(i, i + 200);
    const [{ data: c }, { data: e }] = await Promise.all([
      supabase.from("clients").select("id, default_staff_id, gstins, gstin_info").in("id", part).eq("is_deleted", false)
        .returns<BulkRow[]>(),
      supabase.from("client_compliances").select("id, client_id, active").eq("compliance_type_id", t.id).eq("is_deleted", false).in("client_id", part)
        .returns<{ id: string; client_id: string; active: boolean }[]>(),
    ]);
    clients.push(...(c ?? []));
    existing.push(...(e ?? []));
  }
  const existingByClient = new Map(existing.map((e) => [e.client_id, e]));

  const inserts = [];
  let updated = 0;
  for (const c of clients) {
    const cur = existingByClient.get(c.id);
    // The page does not list these; checked again in case a client changed meanwhile.
    if (t.category === "GST" && !cur?.active && !gstFitsClient(t.code, c.gstins, c.gstin_info)) continue;
    const row = {
      assigned_to: fixedStaff ?? c.default_staff_id,
      ...reviewer,
      start_period: start,
      end_period: end || null,
      active: true,
    };
    if (cur) {
      const { error } = await supabase.from("client_compliances").update(row).eq("id", cur.id);
      if (error) return { errors: [error.message] };
      updated++;
    } else {
      inserts.push({ ...row, client_id: c.id, compliance_type_id: t.id, firm_id: session.user.firm_id });
    }
  }
  for (let i = 0; i < inserts.length; i += 500) {
    const { error } = await supabase.from("client_compliances").insert(inserts.slice(i, i + 500));
    if (error) return { errors: [error.message] };
  }

  revalidatePath("/clients");
  redirect(`/compliances/bulk?type=${t.id}&done=${inserts.length}&updated=${updated}`);
}
