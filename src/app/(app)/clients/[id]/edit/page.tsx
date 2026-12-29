import { notFound } from "next/navigation";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CLIENT_COLUMNS, type Client } from "@/lib/clients";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../../not-allowed";
import { ClientForm } from "../../client-form";
import { pageLists } from "../../../page-lists";

export const metadata = { title: "Edit client" };

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  // Everything at once, with the login check (Row Level Security keeps it safe).
  const { id } = await params;
  const supabase = await createClient();
  const [session, { data: c }, { staff, users, tags }] = await Promise.all([
    requireSession(),
    supabase.from("clients").select(CLIENT_COLUMNS).eq("id", id).eq("is_deleted", false).maybeSingle<Client>(),
    pageLists({ staff: true, users: true, tags: true }),
  ]);
  if (!can(session, "clients_edit")) return <NotAllowed who="someone allowed to add and edit clients" />;
  if (!c) notFound();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Edit {c.name}</CardTitle>
      </CardHeader>
      <CardContent>
        <ClientForm
          id={c.id}
          staff={staff.filter((s) => s.active || s.id === c.default_staff_id)}
          reviewers={users.filter((u) => (u.active && u.role !== "staff") || u.id === c.default_reviewer_id)}
          firmTags={tags.map((t) => t.tag)}
          initial={{
            client_code: c.client_code ?? "",
            name: c.name,
            type: c.type ?? "",
            pan: c.pan ?? "",
            gstins: c.gstins.join("\n"),
            gstin_info: JSON.stringify(c.gstin_info ?? {}),
            tan: c.tan ?? "",
            cin_llpin: c.cin_llpin ?? "",
            contact_person: c.contact_person ?? "",
            mobile: c.mobile ?? "",
            whatsapp_number: c.whatsapp_number ?? "",
            email: c.email ?? "",
            staff: c.default_staff_id ?? "",
            reviewer: c.default_reviewer_id ?? "",
            remarks: c.remarks ?? "",
            tags: (c.tags ?? []).join("\n"),
            active: c.active ? "yes" : "no",
          }}
        />
      </CardContent>
    </Card>
  );
}
