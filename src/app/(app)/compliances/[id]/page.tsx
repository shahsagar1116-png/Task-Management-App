import { notFound } from "next/navigation";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { COMPLIANCE_TYPE_COLUMNS, describeRule, typeToInput, type ComplianceType } from "@/lib/compliance";
import type { StepInput } from "@/lib/steps";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../not-allowed";
import { TypeForm } from "../type-form";

export const metadata = { title: "Edit compliance type" };

export default async function EditTypePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (!can(session, "compliance_setup")) return <NotAllowed who="someone allowed to set up compliances and due dates" />;
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: t }, { data: steps, error: stepsError }] = await Promise.all([
    supabase
      .from("compliance_types")
      .select(COMPLIANCE_TYPE_COLUMNS)
      .eq("id", id)
      .eq("is_deleted", false)
      .maybeSingle<ComplianceType>(),
    supabase
      .from("compliance_steps")
      .select("id, name")
      .eq("compliance_type_id", id)
      .eq("is_deleted", false)
      .order("position")
      .returns<StepInput[]>(),
  ]);
  // Never show an empty list because it could not be read: saving would then remove the steps.
  if (stepsError) throw new Error(stepsError.message);
  if (!t) notFound();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.name}</CardTitle>
        <CardDescription>Default due date now: {describeRule(t.default_due_rule)}.</CardDescription>
      </CardHeader>
      <CardContent>
        <TypeForm id={t.id} initial={{ ...typeToInput(t), steps: JSON.stringify(steps ?? []) }} />
      </CardContent>
    </Card>
  );
}
