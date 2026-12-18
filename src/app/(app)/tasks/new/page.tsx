import Link from "next/link";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { listComplianceTypes } from "@/lib/compliance-db";
import { defaultStartPeriod, periodOptions } from "@/lib/compliance";
import { clientOptions, userOptions } from "../query";
import { gstinName } from "@/lib/gst";
import { TaskForm } from "./task-form";

export const metadata = { title: "New task" };

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const session = await requireSession();
  const { client } = await searchParams;
  const supabase = await createClient();
  const [clients, users, { types }] = await Promise.all([clientOptions({ gstins: true }), userOptions(), listComplianceTypes(supabase)]);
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
          gstins: (c.gstins ?? []).map((g) => ({ gstin: g, name: gstinName(g, c.gstin_info) })),
        }))}
        types={types.map((t) => ({
          id: t.id,
          name: t.name,
          gst: t.category === "GST",
          frequency: t.frequency,
          periods: t.frequency === "one-time" ? [] : periodOptions(t),
          defaultPeriod: t.frequency === "one-time" ? "" : defaultStartPeriod(t),
        }))}
        assignees={active.map((u) => ({ id: u.id, name: u.name }))}
        reviewers={active.filter((u) => u.role !== "staff").map((u) => ({ id: u.id, name: u.name }))}
        initialClient={client ?? ""}
      />
    </div>
  );
}
