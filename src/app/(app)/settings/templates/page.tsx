import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { listTemplates } from "@/lib/followups-db";
import { LANGUAGE_LABELS, TEMPLATE_FIELDS, type MessageData } from "@/lib/followups";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { NotAllowed } from "../../not-allowed";
import { TemplateForm } from "./template-form";

export const metadata = { title: "Message templates" };

export default async function TemplatesPage() {
  const session = await requireSession();
  if (!can(session, "templates_edit")) return <NotAllowed who="someone allowed to edit templates" />;
  const supabase = await createClient();
  const { templates, error } = await listTemplates(supabase);

  const sample: MessageData = {
    client_name: "Shah Traders",
    contact_person: "Rameshbhai",
    compliance: "GSTR-3B (monthly)",
    period: "Nov-2026",
    due_date: "2026-12-20",
    documents: ["Sales register", "Purchase register", "Bank statement"],
    task_title: "GSTR-3B – Nov-2026",
    firm_name: session.firmName,
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Message templates</h1>
        <p className="text-sm text-muted-foreground">
          These messages are used for WhatsApp and email follow-ups on a task. Staff pick one and can edit the text before sending.
        </p>
      </div>
      {error && <Alert tone="error">Could not load templates: {error}. Has the follow-ups database update (0009) been run?</Alert>}

      <Card>
        <CardHeader>
          <CardTitle>Fields you can use</CardTitle>
          <CardDescription>Type a field in curly brackets and the app fills it in for each task.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {TEMPLATE_FIELDS.map((f) => (
              <li key={f.key}>
                <code className="rounded bg-muted px-1">{`{${f.key}}`}</code> {f.meaning}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {templates.map((t) => (
        <Card key={t.id} className={t.active ? "" : "opacity-70"}>
          <CardHeader>
            <CardTitle>
              {t.name}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                {LANGUAGE_LABELS[t.language]}
                {!t.active && " · not in use"}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <TemplateForm template={t} sample={sample} />
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader>
          <CardTitle>Add a template</CardTitle>
        </CardHeader>
        <CardContent>
          <TemplateForm sample={sample} />
        </CardContent>
      </Card>
    </div>
  );
}
