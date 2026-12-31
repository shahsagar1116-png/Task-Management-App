import Link from "next/link";
import { requireSession, can } from "@/lib/session";
import { defaultStartPeriod, periodOptions } from "@/lib/compliance";
import { openExtensions } from "@/lib/compliance-db";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { clientOptions } from "../query";
import { pageLists } from "../../page-lists";
import { gstinName } from "@/lib/gst";
import { TaskForm } from "./task-form";

export const metadata = { title: "New task" };

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const [session, { client }, clients, { users, types }, extended, { data: maps }] = await Promise.all([
    requireSession(),
    searchParams,
    clientOptions({ gstins: true }),
    pageLists({ users: true, types: true }),
    createClient().then(openExtensions),
    // Compliances with a reviewer of their own.
    createClient().then((supabase) =>
      fetchAll<{ client_id: string; compliance_type_id: string; reviewer_id: string }>(() =>
        supabase
          .from("client_compliances")
          .select("client_id, compliance_type_id, reviewer_id")
          .eq("is_deleted", false)
          .eq("active", true)
          .not("reviewer_id", "is", null)
          .order("id"),
      ),
    ),
  ]);
  const reviewersOf = new Map<string, Record<string, string>>();
  for (const m of maps) reviewersOf.set(m.client_id, { ...reviewersOf.get(m.client_id), [m.compliance_type_id]: m.reviewer_id });
  const active = users.filter((u) => u.active);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <Link href="/tasks" className="text-sm text-muted-foreground hover:underline">
          ← Tasks
        </Link>
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">New task</h1>
        {!can(session, "tasks_assign") && (
          <p className="text-sm text-muted-foreground">The task will be assigned to you.</p>
        )}
      </div>
      <TaskForm
        canAssign={can(session, "tasks_assign")}
        clients={clients.map((c) => ({
          id: c.id,
          label: c.client_code ? `${c.name} (${c.client_code})` : c.name,
          staff: c.default_staff_id,
          reviewer: c.default_reviewer_id ?? null,
          reviewers: reviewersOf.get(c.id) ?? {},
          gstins: (c.gstins ?? []).map((g) => ({ gstin: g, name: gstinName(g, c.gstin_info) })),
        }))}
        types={types.map((t) => ({
          id: t.id,
          name: t.name,
          gst: t.category === "GST",
          frequency: t.frequency,
          periods: t.frequency === "one-time" ? [] : periodOptions(t),
          defaultPeriod: t.frequency === "one-time" ? "" : defaultStartPeriod(t, undefined, extended.get(t.id)),
        }))}
        assignees={active.map((u) => ({ id: u.id, name: u.name }))}
        reviewers={active.filter((u) => u.role !== "staff").map((u) => ({ id: u.id, name: u.name }))}
        initialClient={client ?? ""}
      />
    </div>
  );
}
