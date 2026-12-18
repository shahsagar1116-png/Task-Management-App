import { requireSession, can } from "@/lib/session";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../not-allowed";
import { ClientForm } from "../client-form";
import { createClient } from "@/lib/supabase/server";
import { nextClientCode } from "@/lib/clients";
import { firmCodeFormat, firmStaff, firmTags } from "../query";

export const metadata = { title: "Add client" };

export default async function NewClientPage() {
  const session = await requireSession();
  if (!can(session, "clients_edit")) return <NotAllowed who="someone allowed to add and edit clients" />;
  const [staff, format, tags] = await Promise.all([firmStaff(), firmCodeFormat(), firmTags()]);
  const supabase = await createClient();
  const { data: codes } = await supabase.from("clients").select("client_code").eq("is_deleted", false).not("client_code", "is", null);
  const nextCode = nextClientCode((codes ?? []).map((r) => r.client_code), format)();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add client</CardTitle>
      </CardHeader>
      <CardContent>
        <ClientForm
          initial={{ active: "yes" }}
          staff={staff.filter((s) => s.active)}
          firmTags={tags.map((t) => t.tag)}
          nextCode={nextCode}
        />
      </CardContent>
    </Card>
  );
}
