import { requireSession } from "@/lib/session";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../not-allowed";
import { TypeForm } from "../type-form";

export const metadata = { title: "Add compliance type" };

export default async function NewTypePage() {
  const session = await requireSession();
  if (session.user.role === "staff") return <NotAllowed who="a partner or manager" />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Add compliance type</CardTitle>
      </CardHeader>
      <CardContent>
        <TypeForm initial={{ category: "Other", frequency: "monthly", rule_months: "1" }} />
      </CardContent>
    </Card>
  );
}
