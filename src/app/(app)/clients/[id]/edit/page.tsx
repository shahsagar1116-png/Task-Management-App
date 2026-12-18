import { notFound } from "next/navigation";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CLIENT_COLUMNS, type Client } from "@/lib/clients";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../../not-allowed";
import { ClientForm } from "../../client-form";
import { firmGroups, firmStaff } from "../../query";

export const metadata = { title: "Edit client" };

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (!can(session, "clients_edit")) return <NotAllowed who="someone allowed to add and edit clients" />;
  const { id } = await params;

  const supabase = await createClient();
  const { data: c } = await supabase
    .from("clients")
    .select(CLIENT_COLUMNS)
    .eq("id", id)
    .eq("is_deleted", false)
    .maybeSingle<Client>();
  if (!c) notFound();
  const [staff, groups] = await Promise.all([firmStaff(), firmGroups()]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Edit {c.name}</CardTitle>
      </CardHeader>
      <CardContent>
        <ClientForm
          id={c.id}
          staff={staff.filter((s) => s.active || s.id === c.default_staff_id)}
          groups={groups}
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
            group_name: c.group_name ?? "",
            staff: c.default_staff_id ?? "",
            remarks: c.remarks ?? "",
            active: c.active ? "yes" : "no",
          }}
        />
      </CardContent>
    </Card>
  );
}
