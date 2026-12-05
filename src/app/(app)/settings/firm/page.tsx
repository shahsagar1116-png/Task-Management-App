import { requireSession } from "@/lib/session";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../not-allowed";
import { firmCodeFormat } from "../../clients/query";
import { CodeFormatForm } from "./code-format-form";

export const metadata = { title: "Firm settings" };

export default async function FirmSettingsPage() {
  const session = await requireSession();
  if (session.user.role !== "partner") return <NotAllowed who="a partner" />;
  const format = await firmCodeFormat();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Firm settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Client code format</CardTitle>
          <CardDescription>
            When a client is added or imported without a client code, the app gives the next number in this format.
            Codes already given to clients do not change; you can edit any client&apos;s code by hand.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CodeFormatForm initial={format} />
        </CardContent>
      </Card>
    </div>
  );
}
