import { requireSession, can } from "@/lib/session";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../not-allowed";
import { ClientForm } from "../client-form";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { nextClientCode } from "@/lib/clients";
import { firmCodeFormat } from "../query";
import { pageLists } from "../../page-lists";

export const metadata = { title: "Add client" };

export default async function NewClientPage() {
  // Everything at once, with the login check (Row Level Security keeps it safe).
  const supabase = await createClient();
  const [session, { staff, users, tags }, format, { data: codes }] = await Promise.all([
    requireSession(),
    pageLists({ staff: true, users: true, tags: true }),
    firmCodeFormat(),
    // Archived clients count too, so their number is still free when they come back.
    fetchAll<{ client_code: string }>(() => supabase.from("clients").select("client_code").not("client_code", "is", null).order("id")),
  ]);
  if (!can(session, "clients_edit")) return <NotAllowed who="someone allowed to add and edit clients" />;
  const nextCode = nextClientCode(codes.map((r) => r.client_code), format)();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add client</CardTitle>
      </CardHeader>
      <CardContent>
        <ClientForm
          initial={{ active: "yes" }}
          staff={staff.filter((s) => s.active)}
          reviewers={users.filter((u) => u.active && u.role !== "staff")}
          firmTags={tags.map((t) => t.tag)}
          nextCode={nextCode}
        />
      </CardContent>
    </Card>
  );
}
