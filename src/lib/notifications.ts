import "server-only";
import { createClient } from "@/lib/supabase/server";

// In-app notices (spec N3). The database makes them (notify_task_changes in
// 0011_phase8_notifications.sql); Row Level Security shows each person only
// their own.

export type Notice = {
  id: string;
  task_id: string | null;
  kind: "assigned" | "sent_back" | "review";
  message: string;
  read_at: string | null;
  created_at: string;
};

export const NOTICE_LABELS: Record<Notice["kind"], string> = {
  assigned: "Assigned to you",
  sent_back: "Sent back",
  review: "For your review",
};

/** How many unread notices the signed-in person has (0 if the table is not there yet). */
export async function unreadNoticeCount(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("is_deleted", false)
    .is("read_at", null);
  return count ?? 0;
}
