"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { LANGUAGES, LANGUAGE_LABELS, renderTemplate, type MessageData, type Template } from "@/lib/followups";
import { saveTemplate, type TemplateState } from "./actions";
import { textareaClass } from "../../tasks/ui";

const field = "mt-1.5 font-normal leading-normal";

export function TemplateForm({ template, sample }: { template?: Template; sample: MessageData }) {
  const [state, action, pending] = useActionState<TemplateState, FormData>(saveTemplate, {});
  const [language, setLanguage] = useState(template?.language ?? "en");
  const [subject, setSubject] = useState(template?.subject ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [preview, setPreview] = useState(false);

  return (
    <form key={template ? undefined : state.n} action={action} className="flex flex-col gap-3">
      {template && <input type="hidden" name="id" value={template.id} />}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.ok}</Alert>}
      <div className="grid gap-3 sm:grid-cols-[1fr_160px_auto]">
        <Label className="flex flex-col">
          Name
          <Input name="name" required maxLength={100} defaultValue={template?.name} className={field} />
        </Label>
        <Label className="flex flex-col">
          Language
          <Select name="language" value={language} onChange={(e) => setLanguage(e.target.value as Template["language"])} className={field}>
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {LANGUAGE_LABELS[l]}
              </option>
            ))}
          </Select>
        </Label>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={template?.active ?? true} /> In use
        </label>
      </div>
      <Label className="flex flex-col">
        Email subject
        <Input name="subject" maxLength={300} value={subject} onChange={(e) => setSubject(e.target.value)} className={field} />
      </Label>
      <Label className="flex flex-col">
        Message
        <textarea
          name="body"
          required
          maxLength={5000}
          rows={9}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className={`${textareaClass} ${field}`}
        />
      </Label>
      {preview && (
        <div className="rounded-lg border bg-muted/50 p-3 text-sm">
          <p className="mb-1 text-xs text-muted-foreground">Example with a sample client:</p>
          <p className="font-medium">{renderTemplate(subject, sample, language)}</p>
          <p className="mt-2 whitespace-pre-wrap">{renderTemplate(body, sample, language)}</p>
        </div>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : template ? "Save" : "Add template"}
        </Button>
        <Button type="button" variant="outline" onClick={() => setPreview((v) => !v)}>
          {preview ? "Hide example" : "Show example"}
        </Button>
      </div>
    </form>
  );
}
