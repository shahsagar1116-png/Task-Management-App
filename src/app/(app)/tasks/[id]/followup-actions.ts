"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { sendEmail } from "@/lib/email";
import { isEmail, whatsappNumber, type Channel } from "@/lib/followups";
import { taskDbError, TASK_STATUS_LABELS, isTaskStatus } from "@/lib/tasks";

export type FollowUpInput = {
  taskId: string;
  message: string;
  subject?: string;
  clientResponse?: string;
  nextDate?: string; // YYYY-MM-DD
  setWaiting?: boolean;
};
export type FollowUpResult = { ok?: string; error?: string };

const UUID = /^[0-9a-f-]{36}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type TaskRow = {
  id: string;
  client_id: string | null;
  clients: { name: string; email: string | null; mobile: string | null; whatsapp_number: string | null } | null;
};

async function loadTask(taskId: string) {
  const supabase = await createClient();
  // Row Level Security: staff only find their own tasks.
  const { data } = await supabase
    .from("tasks")
    .select("id, client_id, clients(name, email, mobile, whatsapp_number)")
    .eq("id", taskId)
    .eq("is_deleted", false)
    .maybeSingle<TaskRow>();
  return { supabase, task: data };
}

function check(input: FollowUpInput): string | null {
  if (!UUID.test(input.taskId)) return "Task not found.";
  if (input.nextDate && !DATE.test(input.nextDate)) return "The next follow-up date is not a valid date.";
  if ((input.message ?? "").length > 5000) return "The message is too long.";
  return null;
}

async function log(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: FollowUpInput,
  channel: Channel,
  sentTo: string | null,
): Promise<FollowUpResult> {
  const { data, error } = await supabase.rpc("log_follow_up", {
    p_task_id: input.taskId,
    p_channel: channel,
    p_message: (input.message ?? "").trim(),
    p_sent_to: sentTo,
    p_client_response: (input.clientResponse ?? "").trim() || null,
    p_next_follow_up_on: input.nextDate || null,
    p_set_waiting: !!input.setWaiting,
  });
  if (error) return { error: taskDbError(error.message) };
  revalidatePath(`/tasks/${input.taskId}`);
  revalidatePath("/tasks");
  revalidatePath("/dashboard");
  const status = typeof data === "string" && isTaskStatus(data) ? TASK_STATUS_LABELS[data] : null;
  return { ok: status ? `Status: ${status}.` : "Logged." };
}

/** WhatsApp (logged when the button is clicked, spec F2) or a phone call. */
export async function logFollowUp(channel: "whatsapp" | "call", input: FollowUpInput): Promise<FollowUpResult> {
  const bad = check(input);
  if (bad) return { error: bad };
  if (channel === "call" && !(input.message ?? "").trim() && !(input.clientResponse ?? "").trim())
    return { error: "Write what was discussed on the call." };

  // Login check and task read at the same time (RLS limits the read).
  const [session, { supabase, task }] = await Promise.all([getSession(), loadTask(input.taskId)]);
  if (!session) return { error: "Please sign in again." };
  if (!task) return { error: "Task not found." };
  const c = task.clients;
  const sentTo = channel === "whatsapp" ? whatsappNumber(c?.whatsapp_number || c?.mobile) : null;
  const res = await log(supabase, input, channel, sentTo ? `+${sentTo}` : null);
  if (res.error) return res;
  return { ok: `${channel === "whatsapp" ? "WhatsApp message" : "Call"} logged. ${res.ok}` };
}

/** Sends the message from the firm's email to the client and logs it (spec F3). */
export async function sendFollowUpEmail(input: FollowUpInput): Promise<FollowUpResult> {
  const bad = check(input);
  if (bad) return { error: bad };
  const subject = (input.subject ?? "").trim();
  if (!subject) return { error: "Write the email subject." };
  if (!(input.message ?? "").trim()) return { error: "Write the message." };

  // Login check, task and firm details all at once instead of one after another.
  // RLS only shows the user their own firm, so no firm id is needed here.
  const supabaseP = createClient();
  const [session, { supabase, task }, { data: firm }] = await Promise.all([
    getSession(),
    loadTask(input.taskId),
    supabaseP.then((s) => s.from("firms").select("name, email").limit(1).maybeSingle<{ name: string; email: string | null }>()),
  ]);
  if (!session) return { error: "Please sign in again." };
  if (!task) return { error: "Task not found." };
  const to = task.clients?.email?.trim() ?? "";
  if (!isEmail(to)) return { error: "This client has no valid email address. Add it on the client's page." };

  const sent = await sendEmail({
    audience: "client",
    to,
    subject: subject.slice(0, 300),
    text: input.message.trim(),
    replyTo: firm?.email,
    fromName: firm?.name,
  });
  if (!sent.ok) return { error: sent.error };

  const res = await log(supabase, input, "email", sent.sentTo !== to ? `${to} (test mode: went to ${sent.sentTo})` : to);
  if (res.error) return { error: `The email was sent, but logging it failed: ${res.error}` };
  const testNote = sent.sentTo !== to ? ` (test mode: delivered to ${sent.sentTo}, not the client)` : "";
  return { ok: `Email sent to ${to}${testNote}. ${res.ok}` };
}
