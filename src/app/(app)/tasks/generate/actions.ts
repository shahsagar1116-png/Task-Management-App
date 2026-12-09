"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession, can } from "@/lib/session";
import { fillCalendar, generateTasks, listComplianceTypes } from "@/lib/compliance-db";

/** "Generate tasks" button (spec R1): fill the calendar, then create the tasks shown in the preview. */
export async function generateTasksAction(): Promise<void> {
  const session = await getSession();
  if (!session || !can(session, "generate_tasks")) redirect("/tasks/generate");
  const supabase = await createClient();
  const { types } = await listComplianceTypes(supabase);
  const fill = await fillCalendar(supabase, { firmId: session.user.firm_id, types });
  if (fill.error) redirect(`/tasks/generate?error=${encodeURIComponent(fill.error)}`);
  const { tasks, error } = await generateTasks(supabase, { preview: false });
  revalidatePath("/tasks");
  redirect(error ? `/tasks/generate?error=${encodeURIComponent(error)}` : `/tasks/generate?created=${tasks.length}`);
}
