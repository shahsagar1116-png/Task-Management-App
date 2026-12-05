import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { COMPLIANCE_TYPE_COLUMNS, describeRule, typeToInput, type ComplianceType } from "@/lib/compliance";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../not-allowed";
import { TypeForm } from "../type-form";

export const metadata = { title: "Edit compliance type" };

export default async function EditTypePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (session.user.role === "staff") return <NotAllowed who="a partner or manager" />;
  const { id } = await params;
  const supabase = await createClient();
  const { data: t } = await supabase
    .from("compliance_types")
    .select(COMPLIANCE_TYPE_COLUMNS)
    .eq("id", id)
    .eq("is_deleted", false)
    .maybeSingle<ComplianceType>();
  if (!t) notFound();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.name}</CardTitle>
        <CardDescription>Default due date now: {describeRule(t.default_due_rule)}.</CardDescription>
      </CardHeader>
      <CardContent>
        <TypeForm id={t.id} initial={typeToInput(t)} />
      </CardContent>
    </Card>
  );
}
