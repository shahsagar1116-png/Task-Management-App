import Link from "next/link";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { canReview, type ReviewerMap } from "@/lib/reviewers";
import { NotAllowed } from "../../not-allowed";
import { pageLists } from "../../page-lists";
import { ReviewerForm } from "./reviewer-form";

export const metadata = { title: "Change reviewers" };

export default async function ReviewersPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const supabase = await createClient();
  const [session, sp, { types, users }, { data: clients, error }, { data: maps, error: mapError }] = await Promise.all([
    requireSession(),
    searchParams,
    pageLists({ types: true, users: true }),
    fetchAll<{
      id: string;
      name: string;
      client_code: string | null;
      tags: string[] | null;
      default_staff_id: string | null;
      default_reviewer_id: string | null;
    }>(() =>
      supabase
        .from("clients")
        .select("id, name, client_code, tags, default_staff_id, default_reviewer_id")
        .eq("is_deleted", false)
        .eq("active", true)
        .order("name")
        .order("id"),
    ),
    fetchAll<{ client_id: string; compliance_type_id: string; assigned_to: string | null; reviewer_id: string | null }>(() =>
      supabase
        .from("client_compliances")
        .select("client_id, compliance_type_id, assigned_to, reviewer_id")
        .eq("is_deleted", false)
        .eq("active", true)
        .order("id"),
    ),
  ]);
  if (!can(session, "compliance_mapping")) return <NotAllowed who="someone allowed to map compliances" />;

  const byClient = new Map<string, ReviewerMap[]>();
  for (const m of maps) {
    const row = { type: m.compliance_type_id, staff: m.assigned_to, reviewer: m.reviewer_id };
    const list = byClient.get(m.client_id);
    if (list) list.push(row);
    else byClient.set(m.client_id, [row]);
  }
  const used = new Set(maps.map((m) => m.compliance_type_id));
  const problem = error ?? mapError;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/compliances" className="text-sm text-muted-foreground hover:underline">
          ← Compliance types
        </Link>
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Change reviewers</h1>
        <p className="text-sm text-muted-foreground">
          Set who checks the work, for many clients in one step. Who does the work is not changed.
        </p>
      </div>
      {problem ? (
        <p className="text-sm text-destructive">Could not load the clients: {problem.message}</p>
      ) : (
        <ReviewerForm
          types={types
            .filter((t) => used.has(t.id))
            .map((t) => ({ id: t.id, code: t.code, name: t.name, category: t.category }))}
          initialType={sp.type ?? ""}
          clients={clients.map((c) => ({
            id: c.id,
            name: c.name,
            code: c.client_code,
            tags: c.tags ?? [],
            staff: c.default_staff_id,
            reviewer: c.default_reviewer_id,
            maps: byClient.get(c.id) ?? [],
          }))}
          users={users.map((u) => ({ id: u.id, name: u.name }))}
          reviewers={users.filter(canReview).map((u) => ({ id: u.id, name: u.name }))}
          canEditClients={can(session, "clients_edit")}
          canChangeTasks={can(session, "tasks_assign")}
        />
      )}
    </div>
  );
}
