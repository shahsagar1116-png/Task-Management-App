import "server-only";

// In-app notices (spec N3). The database makes them (notify_task_changes in
// 0011_phase8_notifications.sql); Row Level Security shows each person only
// their own. The unread count comes with the session (app_context).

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

