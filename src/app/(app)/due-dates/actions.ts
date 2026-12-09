"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession, can } from "@/lib/session";
import type { Permission } from "@/lib/permissions";
import { defaultFillYears } from "@/lib/compliance";
import { fillCalendar, listComplianceTypes } from "@/lib/compliance-db";

async function editorSession(perm: Permission) {
  const session = await getSession();
  return session && can(session, perm) ? session : null;
}

/** Adds default dates for last, this and next financial year (S4). Existing dates are kept. */
export async function fillCalendarAction(): Promise<void> {
  const session = await editorSession("compliance_setup");
  if (!session) redirect("/due-dates");
  const supabase = await createClient();
  const { types } = await listComplianceTypes(supabase);
  const { added, error } = await fillCalendar(supabase, {
    firmId: session.user.firm_id,
    types,
    years: defaultFillYears(),
  });
  revalidatePath("/due-dates");
  redirect(error ? `/due-dates?fillerror=${encodeURIComponent(error)}` : `/due-dates?filled=${added}`);
}

export type DueDateFormState = { errors?: string[]; values?: { due_date: string; extended_due_date: string; notes: string } };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Edit a due date or enter an extension (S2). Open tasks follow (S3). */
export async function saveDueDate(_prev: DueDateFormState, formData: FormData): Promise<DueDateFormState> {
  const id = String(formData.get("id") ?? "");
  const values = {
    due_date: String(formData.get("due_date") ?? "").trim(),
    extended_due_date: String(formData.get("extended_due_date") ?? "").trim(),
    notes: String(formData.get("notes") ?? "").trim().slice(0, 500),
  };
  const session = await editorSession("compliance_setup");
  if (!session) return { errors: ["Your role is not allowed to change due dates."], values };

  const errors: string[] = [];
  if (!DATE.test(values.due_date)) errors.push("Enter the due date.");
  if (values.extended_due_date && !DATE.test(values.extended_due_date)) errors.push("The extended due date is not a valid date.");
  if (values.extended_due_date && DATE.test(values.due_date) && values.extended_due_date <= values.due_date)
    errors.push("The extended due date must be after the original due date.");
  if (errors.length) return { errors, values };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_due_date", {
    p_id: id,
    p_due_date: values.due_date,
    p_extended_due_date: values.extended_due_date || null,
    p_notes: values.notes,
  });
  if (error) return { errors: [error.message], values };

  revalidatePath("/due-dates");
  redirect(`/due-dates/${id}?changed=${Number(data) || 0}`);
}
