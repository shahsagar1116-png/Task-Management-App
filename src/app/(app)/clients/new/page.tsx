import { requireSession } from "@/lib/session";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../not-allowed";
import { ClientForm } from "../client-form";
import { firmGroups, firmStaff } from "../query";

export const metadata = { title: "Add client" };

export default async function NewClientPage() {
  const session = await requireSession();
  if (session.user.role === "staff") return <NotAllowed who="a partner or manager" />;
  const [staff, groups] = await Promise.all([firmStaff(), firmGroups()]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add client</CardTitle>
      </CardHeader>
      <CardContent>
        <ClientForm initial={{ active: "yes" }} staff={staff.filter((s) => s.active)} groups={groups} />
      </CardContent>
    </Card>
  );
}
