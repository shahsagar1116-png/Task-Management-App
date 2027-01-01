"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, getSession, type Session } from "@/lib/session";
import { COMPLIANCE_TYPE_COLUMNS, parsePeriodLabel, periodKindFor, todayIst, type ComplianceType } from "@/lib/compliance";
import {
  TASK_STATUS_LABELS,
  canMove,
  isPriority,
  isTaskStatus,
  taskDbError,
  taskTitle,
  addDays,
  EDITABLE_FIELDS,
  type EditableField,
  type TaskStatus,
} from "@/lib/tasks";
import { STEP_MAX_LENGTH, isStepState } from "@/lib/steps";
import { gstDueShift, gstinTitleSuffix, type GstinInfo } from "@/lib/gst";

const UUID = /^[0-9a-f-]{36}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (fd: FormData, k: string, max = 500) => String(fd.get(k) ?? "").trim().slice(0, max);
// Role ticks on the Users page (the database checks the same).
const canAssign = (s: Session) => can(s, "tasks_assign");
const canClose = (s: Session) => can(s, "tasks_close");

// ---------- Create a task (T3) -----------------------------------------------

export type TaskInput = {
  client_id?: string;
  compliance_type_id?: string;
  period_label?: string;
  gstin?: string;
  title?: string;
  assigned_to?: string;
  reviewer_id?: string;
  due_date?: string;
  priority?: string;
  remarks?: string;
};
export type CreateState = { errors?: string[]; values?: TaskInput };

const INPUT_FIELDS: (keyof TaskInput)[] = [
  "client_id", "compliance_type_id", "period_label", "gstin", "title", "assigned_to", "reviewer_id", "due_date", "priority", "remarks",
];

export async function createTask(_prev: CreateState, fd: FormData): Promise<CreateState> {
  const v: TaskInput = {};
  for (const k of INPUT_FIELDS) v[k] = str(fd, k, k === "remarks" ? 2000 : 200);
  const session = await getSession();
  if (!session) return { errors: ["Please sign in again."], values: v };
  // Without "give work to others", people create tasks for themselves only.
  if (!canAssign(session)) v.assigned_to = session.user.id;

  const errors: string[] = [];
  if (!UUID.test(v.client_id ?? "")) errors.push("Choose the client.");
  if (v.assigned_to && !UUID.test(v.assigned_to)) errors.push("Choose who the task is assigned to.");
  if (v.reviewer_id && !UUID.test(v.reviewer_id)) errors.push("Choose a reviewer from the list.");
  if (v.due_date && !DATE.test(v.due_date)) errors.push("The due date is not a valid date.");
  const priority = isPriority(v.priority) ? v.priority : "normal";

  const supabase = await createClient();
  let type: ComplianceType | null = null;
  let period: string | null = null;
  if (v.compliance_type_id) {
    if (!UUID.test(v.compliance_type_id)) errors.push("Choose a compliance from the list.");
    else {
      const { data } = await supabase
        .from("compliance_types")
        .select(COMPLIANCE_TYPE_COLUMNS)
        .eq("id", v.compliance_type_id)
        .eq("is_deleted", false)
        .maybeSingle<ComplianceType>();
      type = data;
      if (!type) errors.push("That compliance could not be found.");
    }
  }
  if (type && type.frequency !== "one-time") {
    const p = parsePeriodLabel(v.period_label ?? "");
    const kind = periodKindFor(type.frequency, type.annual_label);
    if (!p) errors.push("Enter the period, for example Nov-2026, Q3 FY 2026-27 or FY 2026-27.");
    else if (p.kind !== kind) errors.push(`${type.name} needs a ${kind === "FY" || kind === "AY" ? `${kind} year` : kind} period.`);
    else period = p.label;
  } else if (v.period_label) {
    period = v.period_label;
  }

  // GST return: which GSTIN (asked when the client has more than one).
  let gstin: string | null = null;
  let clientGstins: string[] = [];
  let gstinInfo: GstinInfo = {};
  if (type?.category === "GST" && UUID.test(v.client_id ?? "")) {
    const { data: c } = await supabase
      .from("clients")
      .select("gstins, gstin_info")
      .eq("id", v.client_id!)
      .maybeSingle<{ gstins: string[]; gstin_info: GstinInfo }>();
    clientGstins = c?.gstins ?? [];
    gstinInfo = c?.gstin_info ?? {};
    const wanted = (v.gstin ?? "").trim().toUpperCase();
    if (clientGstins.length === 1) gstin = clientGstins[0];
    else if (clientGstins.length > 1) {
      if (clientGstins.includes(wanted)) gstin = wanted;
      else errors.push("Choose the GSTIN this return is for.");
    }
  }

  let title = v.title ?? "";
  if (!title && type && period) title = taskTitle(type.name, period) + gstinTitleSuffix(gstin, clientGstins, gstinInfo);
  if (!title) errors.push("Enter a title for the task.");
  if (errors.length) return { errors, values: v };

  // Due date from the calendar when left blank.
  let due = v.due_date || null;
  if (!due && type && period) {
    const { data } = await supabase
      .from("due_dates")
      .select("due_date, extended_due_date")
      .eq("compliance_type_id", type.id)
      .eq("period_label", period)
      .eq("is_deleted", false)
      .maybeSingle<{ due_date: string; extended_due_date: string | null }>();
    due = data ? addDays(data.extended_due_date ?? data.due_date, gstDueShift(type.code, gstin)) : null;
  }

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      firm_id: session.user.firm_id,
      client_id: v.client_id,
      compliance_type_id: type?.id ?? null,
      period_label: period,
      gstin,
      title,
      assigned_to: v.assigned_to || null,
      reviewer_id: v.reviewer_id || null,
      due_date: due,
      priority,
      remarks: v.remarks || null,
      source: "manual",
    })
    .select("id")
    .single<{ id: string }>();
  if (error) return { errors: [taskDbError(error.message)], values: v };

  revalidatePath("/tasks");
  redirect(`/tasks/${data.id}?created=1`);
}

export type SimpleState = { error?: string; ok?: string; n?: number };

// ---------- Edit one detail in place ------------------------------------------


/** Saves one field of a task (the click-to-edit details). The database records the change in the history. */
export async function saveTaskField(_prev: SimpleState, fd: FormData): Promise<SimpleState> {
  const id = str(fd, "id");
  const field = str(fd, "field") as EditableField;
  const raw = String(fd.get("value") ?? "").trim();
  const n = (_prev.n ?? 0) + 1;
  if (!UUID.test(id) || !(EDITABLE_FIELDS as readonly string[]).includes(field)) return { error: "Please sign in again.", n };
  const session = await getSession();
  if (!session) return { error: "Please sign in again.", n };

  let value: string | null = raw || null;
  switch (field) {
    case "title":
      if (!raw) return { error: "The title cannot be blank.", n };
      value = raw.slice(0, 200);
      break;
    case "assigned_to":
    case "reviewer_id":
      if (!canAssign(session)) return { error: "Your role is not allowed to change who works on or reviews a task.", n };
      if (raw && !UUID.test(raw)) return { error: "Choose a person from the list.", n };
      break;
    case "due_date":
    case "next_follow_up_on":
      if (raw && !DATE.test(raw)) return { error: "That is not a valid date.", n };
      if (field === "next_follow_up_on" && !raw) return { error: "Enter the next follow-up date.", n };
      break;
    case "completed_on":
      if (!DATE.test(raw)) return { error: "Enter the date the task was filed.", n };
      if (raw > todayIst()) return { error: "The filing date cannot be in the future.", n };
      break;
    case "priority":
      if (!isPriority(raw)) return { error: "Choose a priority.", n };
      break;
    case "acknowledgement_no":
      value = raw.slice(0, 100) || null;
      break;
    case "remarks":
      value = raw.slice(0, 2000) || null;
      break;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").update({ [field]: value }).eq("id", id).select("id");
  if (error) return { error: taskDbError(error.message), n };
  if (!data?.length) return { error: "You are not allowed to change this task.", n };
  revalidatePath(`/tasks/${id}`);
  return { ok: "Saved.", n };
}

// ---------- Change status (Section 7) ------------------------------------------

export async function changeStatus(_prev: SimpleState, fd: FormData): Promise<SimpleState> {
  const id = str(fd, "id");
  const to = str(fd, "status");
  if (!UUID.test(id)) return { error: "Please sign in again." };
  if (!isTaskStatus(to)) return { error: "Choose the new status." };

  const supabase = await createClient();
  // Login check and reading the task at the same time (RLS limits the read).
  const [session, { data: task }] = await Promise.all([
    getSession(),
    supabase
      .from("tasks")
      .select("status, acknowledgement_no")
      .eq("id", id)
      .maybeSingle<{ status: TaskStatus; acknowledgement_no: string | null }>(),
  ]);
  if (!session) return { error: "Please sign in again." };
  if (!task) return { error: "This task could not be found." };
  if (!canMove(task.status, to, canClose(session)))
    return {
      error: `You cannot move this task from “${TASK_STATUS_LABELS[task.status]}” to “${TASK_STATUS_LABELS[to]}”.`,
    };

  const changes: Record<string, unknown> = { status: to };
  const comment = str(fd, "comment", 2000);
  if (task.status === "ready_for_review" && to === "in_progress" && !comment)
    return { error: "Write what needs correcting, so the person knows what to fix." };
  if (to === "ready_for_review") {
    const reviewer = str(fd, "reviewer_id");
    if (reviewer && !UUID.test(reviewer)) return { error: "Choose a reviewer from the list." };
    if (reviewer) changes.reviewer_id = reviewer;
  }
  if (to === "waiting_on_client") {
    const next = str(fd, "next_follow_up_on");
    if (!DATE.test(next)) return { error: "Enter the next follow-up date." };
    if (next < todayIst()) return { error: "The next follow-up date cannot be in the past." };
    changes.next_follow_up_on = next;
  }
  if (to === "not_applicable") {
    const reason = str(fd, "status_reason");
    if (!reason) return { error: "Enter the reason why this task is not applicable." };
    changes.status_reason = reason;
  }
  if (to === "filed") {
    const ack = str(fd, "acknowledgement_no", 100);
    if (ack) changes.acknowledgement_no = ack;
    const filed = str(fd, "completed_on");
    if (filed) {
      if (!DATE.test(filed)) return { error: "The filing date is not a valid date." };
      if (filed > todayIst()) return { error: "The filing date cannot be in the future." };
      changes.completed_on = filed;
    }
  }

  const { data, error } = await supabase.from("tasks").update(changes).eq("id", id).select("id");
  if (error) return { error: taskDbError(error.message) };
  if (!data?.length) return { error: "You are not allowed to change this task." };

  if (comment) await addCommentRow(id, session, comment);

  revalidatePath(`/tasks/${id}`);
  revalidatePath("/tasks");
  return { ok: `Status changed to “${TASK_STATUS_LABELS[to]}”.` };
}

// ---------- Comments ----------------------------------------------------------

async function addCommentRow(taskId: string, session: Session, comment: string) {
  const supabase = await createClient();
  return supabase.from("task_activity").insert({
    firm_id: session.user.firm_id,
    task_id: taskId,
    user_id: session.user.id,
    action: "comment",
    comment,
  });
}

export async function addComment(_prev: SimpleState, fd: FormData): Promise<SimpleState> {
  const id = str(fd, "id");
  const comment = str(fd, "comment", 2000);
  const session = await getSession();
  if (!session || !UUID.test(id)) return { error: "Please sign in again." };
  if (!comment) return { error: "Write a comment first." };
  const { error } = await addCommentRow(id, session, comment);
  if (error) return { error: taskDbError(error.message) };
  revalidatePath(`/tasks/${id}`);
  return { ok: "Comment added.", n: (_prev.n ?? 0) + 1 };
}

// ---------- Document checklist -------------------------------------------------

export async function toggleDocument(fd: FormData): Promise<void> {
  const id = str(fd, "doc_id");
  const taskId = str(fd, "task_id");
  if (!UUID.test(id) || !UUID.test(taskId)) return;
  const supabase = await createClient();
  await supabase.from("task_documents").update({ received: fd.get("received") === "true" }).eq("id", id);
  revalidatePath(`/tasks/${taskId}`);
}

export async function removeDocument(fd: FormData): Promise<void> {
  const id = str(fd, "doc_id");
  const taskId = str(fd, "task_id");
  if (!UUID.test(id) || !UUID.test(taskId)) return;
  const session = await getSession();
  // Removing is a delete, so it is for a partner (the database checks this too).
  if (!session || !can(session, "tasks_archive")) return;
  const supabase = await createClient();
  await supabase.from("task_documents").update({ is_deleted: true }).eq("id", id);
  revalidatePath(`/tasks/${taskId}`);
}

export async function addDocument(_prev: SimpleState, fd: FormData): Promise<SimpleState> {
  const taskId = str(fd, "task_id");
  const name = str(fd, "document_name", 200);
  const session = await getSession();
  if (!session || !UUID.test(taskId)) return { error: "Please sign in again." };
  if (!name) return { error: "Enter the document name." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("task_documents")
    .insert({ firm_id: session.user.firm_id, task_id: taskId, document_name: name });
  if (error) return { error: taskDbError(error.message) };
  revalidatePath(`/tasks/${taskId}`);
  return { ok: "Added.", n: (_prev.n ?? 0) + 1 };
}

// ---------- Work steps (0028) --------------------------------------------------

/** Ticks a step, unticks it or marks it "Not needed". Who and when is saved by the database. */
export async function setStepState(fd: FormData): Promise<void> {
  const id = str(fd, "step_id");
  const taskId = str(fd, "task_id");
  const state = str(fd, "state");
  if (!UUID.test(id) || !UUID.test(taskId) || !isStepState(state)) return;
  const supabase = await createClient();
  const { data, error } = await supabase.from("task_steps").update({ state }).eq("id", id).select("id");
  stepSaved(taskId, error?.message ?? (data?.length ? null : "You are not allowed to change this task."));
}

export async function removeStep(fd: FormData): Promise<void> {
  const id = str(fd, "step_id");
  const taskId = str(fd, "task_id");
  if (!UUID.test(id) || !UUID.test(taskId)) return;
  const supabase = await createClient();
  // The database checks the role ("Archive tasks"), as for documents.
  const { error } = await supabase.from("task_steps").update({ is_deleted: true }).eq("id", id);
  stepSaved(taskId, error?.message ?? null);
}

/** Shows the change, or why it could not be made (for example, the task was closed meanwhile). */
function stepSaved(taskId: string, error: string | null) {
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  if (error) redirect(`/tasks/${taskId}?error=${encodeURIComponent(taskDbError(error))}`);
}

export async function addStep(_prev: SimpleState, fd: FormData): Promise<SimpleState> {
  const taskId = str(fd, "task_id");
  const name = str(fd, "name", STEP_MAX_LENGTH);
  const session = await getSession();
  if (!session || !UUID.test(taskId)) return { error: "Please sign in again." };
  if (!name) return { error: "Enter the step." };
  const supabase = await createClient();
  const { error } = await supabase.from("task_steps").insert({ firm_id: session.user.firm_id, task_id: taskId, name });
  if (error) return { error: taskDbError(error.message) };
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return { ok: "Added.", n: (_prev.n ?? 0) + 1 };
}

// ---------- Delete / restore (partner) -----------------------------------------

export async function setTaskDeleted(fd: FormData): Promise<void> {
  const id = str(fd, "id");
  const deleted = fd.get("deleted") === "true";
  const session = await getSession();
  if (!session || !can(session, "tasks_archive") || !UUID.test(id)) redirect("/tasks");
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").update({ is_deleted: deleted }).eq("id", id);
  if (error) {
    const why = /duplicate key/.test(error.message)
      ? "Another task for this client, compliance and period is already in the list, so this one stays archived."
      : taskDbError(error.message);
    redirect(`/tasks/${id}?error=${encodeURIComponent(why)}`);
  }
  revalidatePath("/tasks");
  redirect(deleted ? "/tasks?removed=1" : `/tasks/${id}`);
}

// ---------- Bulk actions (T5) ---------------------------------------------------

export type BulkState = { error?: string; ok?: string; failures?: string[]; n?: number };

export async function bulkUpdate(prev: BulkState, fd: FormData): Promise<BulkState> {
  const n = (prev.n ?? 0) + 1;
  const session = await getSession();
  if (!session) return { error: "Please sign in again.", n };
  const ids = [...new Set(fd.getAll("ids").map(String).filter((i) => UUID.test(i)))].slice(0, 500);
  const op = str(fd, "op");
  if (!ids.length) return { error: "Tick at least one task first.", n };

  const changes: Record<string, unknown> = {};
  let target: TaskStatus | null = null;
  if (op === "reassign" || op === "reviewer" || op === "due") {
    if (!canAssign(session)) return { error: "Your role is not allowed to reassign tasks or change reviewers and due dates.", n };
    if (op === "reassign") {
      const to = str(fd, "assigned_to");
      if (!UUID.test(to)) return { error: "Choose who to assign the tasks to.", n };
      changes.assigned_to = to;
    } else if (op === "reviewer") {
      const to = str(fd, "reviewer_id");
      if (!UUID.test(to)) return { error: "Choose the new reviewer.", n };
      changes.reviewer_id = to;
    } else {
      const due = str(fd, "due_date");
      if (!DATE.test(due)) return { error: "Choose the new due date.", n };
      changes.due_date = due;
    }
  } else if (op === "status") {
    const to = str(fd, "status");
    if (!isTaskStatus(to)) return { error: "Choose the new status.", n };
    target = to;
    changes.status = to;
    if (to === "waiting_on_client") {
      const next = str(fd, "next_follow_up_on");
      if (!DATE.test(next)) return { error: "Enter the next follow-up date for “Waiting on client”.", n };
      changes.next_follow_up_on = next;
    }
    if (to === "not_applicable") {
      const reason = str(fd, "status_reason");
      if (!reason) return { error: "Enter the reason for “Not applicable”.", n };
      changes.status_reason = reason;
    }
  } else {
    return { error: "Choose what to change.", n };
  }

  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("tasks")
    .select("id, title, status, client_id, compliance_type_id")
    .in("id", ids)
    .returns<{ id: string; title: string; status: TaskStatus; client_id: string | null; compliance_type_id: string | null }[]>();
  const failures: string[] = [];
  let done = 0;
  const future = new Map<string, string[]>(); // compliance -> clients whose next tasks get this reviewer too
  const wantFuture = op === "reviewer" && fd.get("future") === "on" && can(session, "compliance_mapping");
  for (const t of rows ?? []) {
    if (target && t.status === target) continue;
    if (target && !canMove(t.status, target, canClose(session))) {
      failures.push(`${t.title}: cannot move from “${TASK_STATUS_LABELS[t.status]}” to “${TASK_STATUS_LABELS[target]}”.`);
      continue;
    }
    const { data, error } = await supabase.from("tasks").update(changes).eq("id", t.id).select("id");
    if (error) failures.push(`${t.title}: ${taskDbError(error.message)}`);
    else if (!data?.length) failures.push(`${t.title}: you are not allowed to change this task.`);
    else {
      done++;
      if (wantFuture && t.client_id && t.compliance_type_id)
        future.set(t.compliance_type_id, [...(future.get(t.compliance_type_id) ?? []), t.client_id]);
    }
  }
  let later = 0;
  for (const [type, clients] of future) {
    const { data, error } = await supabase.rpc("set_reviewers", {
      p_clients: clients,
      p_types: [type],
      p_reviewer: changes.reviewer_id,
      p_tasks: false,
    });
    if (error) {
      failures.push(`Future tasks: ${taskDbError(error.message)}`);
      break;
    }
    later += (data as { changed: number }).changed;
  }
  if (later) revalidatePath("/clients", "layout");

  revalidatePath("/tasks");
  return {
    ok:
      `${done} task${done === 1 ? "" : "s"} updated.` +
      (wantFuture ? ` Reviewer for future tasks changed on ${later} client compliance${later === 1 ? "" : "s"}.` : ""),
    failures: failures.length ? failures : undefined,
    n,
  };
}
