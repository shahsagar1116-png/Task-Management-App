import Link from "next/link";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { NOTICE_LABELS, type Notice } from "@/lib/notifications";
import { Card, CardContent } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { markAllRead } from "./actions";

export const metadata = { title: "Notices" };

function timeIst(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso),
  );
}

export default async function NotificationsPage() {
  const supabase = await createClient();
  const [, { data, error }] = await Promise.all([
    requireSession(),
    supabase
      .from("notifications")
      .select("id, task_id, kind, message, read_at, created_at")
      .eq("is_deleted", false)
      .order("created_at", { ascending: false })
      .limit(100)
      .returns<Notice[]>(),
  ]);
  const notices = data ?? [];
  const unread = notices.filter((n) => !n.read_at).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Notices</h1>
        {unread > 0 && (
          <form action={markAllRead} className="ml-auto">
            <SubmitButton variant="outline" size="sm" pendingText="Marking…">
              Mark all as read
            </SubmitButton>
          </form>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        You get a notice when someone assigns you a task, sends your task back from review, or marks a task you review
        as ready for review. Tasks made by the daily job are listed in your 8 AM email instead.
      </p>
      {error && <p className="text-sm text-red-700">Could not load notices. Has the database update (0011) been run?</p>}
      <Card>
        <CardContent className="p-0">
          {notices.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No notices yet.</p>
          ) : (
            <ul className="divide-y">
              {notices.map((n) => (
                <li key={n.id}>
                  <Link
                    href={`/notifications/open?id=${n.id}`}
                    prefetch={false}
                    className={"flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 hover:bg-muted " + (n.read_at ? "text-muted-foreground" : "font-medium")}
                  >
                    {!n.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-red-600" aria-label="New" />}
                    <span className="rounded bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                      {NOTICE_LABELS[n.kind]}
                    </span>
                    <span className="min-w-0 flex-1">{n.message}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {formatDate(n.created_at)} {timeIst(n.created_at)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
