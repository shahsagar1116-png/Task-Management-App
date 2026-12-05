"use client";

import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { LANGUAGE_LABELS, renderTemplate, whatsappUrl, type MessageData, type Template } from "@/lib/followups";
import { logFollowUp, sendFollowUpEmail, type FollowUpResult } from "./followup-actions";
import { textareaClass } from "../ui";

const field = "mt-1.5 font-normal leading-normal";

export function FollowUpPanel({
  taskId,
  templates,
  data,
  whatsapp,
  email,
  emailReady,
  testMode,
  today,
  defaultNext,
  canSetWaiting,
  isWaiting,
}: {
  taskId: string;
  templates: Template[];
  data: MessageData;
  whatsapp: string | null; // 91XXXXXXXXXX
  email: string | null;
  emailReady: boolean;
  testMode: string | null;
  today: string;
  defaultNext: string;
  canSetWaiting: boolean;
  isWaiting: boolean;
}) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const template = templates.find((t) => t.id === templateId) ?? templates[0];
  const initial = useMemo(
    () => ({
      subject: template ? renderTemplate(template.subject, data, template.language) : "",
      body: template ? renderTemplate(template.body, data, template.language) : "",
    }),
    [template, data],
  );
  const [subject, setSubject] = useState(initial.subject);
  const [message, setMessage] = useState(initial.body);
  const [nextDate, setNextDate] = useState(defaultNext);
  const [setWaiting, setSetWaiting] = useState(canSetWaiting);
  const [callNote, setCallNote] = useState("");
  const [callReply, setCallReply] = useState("");
  const [showCall, setShowCall] = useState(false);
  const [result, setResult] = useState<FollowUpResult>({});
  const [pending, start] = useTransition();

  function chooseTemplate(id: string) {
    setTemplateId(id);
    const t = templates.find((x) => x.id === id);
    if (t) {
      setSubject(renderTemplate(t.subject, data, t.language));
      setMessage(renderTemplate(t.body, data, t.language));
    }
  }

  const common = { taskId, nextDate: nextDate || undefined, setWaiting: canSetWaiting && setWaiting };

  function openWhatsApp() {
    if (!whatsapp || !message.trim()) return;
    // Open first (inside the click) so the browser does not block the new tab.
    window.open(whatsappUrl(whatsapp, message.trim()), "_blank", "noopener,noreferrer");
    start(async () => setResult(await logFollowUp("whatsapp", { ...common, message })));
  }

  function sendEmailNow() {
    start(async () => setResult(await sendFollowUpEmail({ ...common, subject, message })));
  }

  function logCall() {
    start(async () => {
      const r = await logFollowUp("call", { ...common, message: callNote, clientResponse: callReply });
      setResult(r);
      if (r.ok) {
        setCallNote("");
        setCallReply("");
        setShowCall(false);
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {result.error && <Alert tone="error">{result.error}</Alert>}
      {result.ok && <Alert tone="success">{result.ok}</Alert>}
      {testMode && (
        <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">
          Test mode: emails go to {testMode}, not to the client.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Label className="flex flex-col">
          Message template
          <Select value={templateId} onChange={(e) => chooseTemplate(e.target.value)} className={field}>
            {templates.map((t) => (
              <option key={t.id || t.name} value={t.id}>
                {t.name} · {LANGUAGE_LABELS[t.language]}
              </option>
            ))}
          </Select>
        </Label>
        <Label className="flex flex-col">
          Email subject
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={300} className={field} />
        </Label>
      </div>
      <Label className="flex flex-col">
        Message (you can edit it before sending)
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={5000}
          rows={9}
          className={`${textareaClass} ${field}`}
        />
      </Label>

      <div className="grid gap-3 sm:grid-cols-2">
        <Label className="flex flex-col">
          Next follow-up date
          <Input type="date" value={nextDate} min={today} onChange={(e) => setNextDate(e.target.value)} className={field} />
        </Label>
        <div className="flex items-end pb-1 text-sm">
          {canSetWaiting ? (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={setWaiting} onChange={(e) => setSetWaiting(e.target.checked)} />
              Also move the task to “Waiting on client”
            </label>
          ) : isWaiting ? (
            <span className="text-muted-foreground">The task’s next follow-up date will change to this date.</span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          onClick={openWhatsApp}
          disabled={pending || !whatsapp || !message.trim()}
          className="bg-green-600 text-white hover:bg-green-700"
          title={whatsapp ? `Opens WhatsApp for +${whatsapp}` : "The client has no mobile / WhatsApp number"}
        >
          WhatsApp
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={sendEmailNow}
          disabled={pending || !email || !emailReady || !message.trim()}
          title={!email ? "The client has no email address" : !emailReady ? "Email sending is not set up yet" : `Sends to ${email}`}
        >
          {pending ? "Working…" : "Send email"}
        </Button>
        <Button type="button" variant="outline" onClick={() => setShowCall((v) => !v)} disabled={pending}>
          Log a phone call
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {whatsapp ? `WhatsApp: +${whatsapp}` : "No WhatsApp number for this client."}{" "}
        · {email ? `Email: ${email}` : "No email address for this client."}
        {!emailReady && " · Email sending is not set up yet."}
      </p>

      {showCall && (
        <div className="flex flex-col gap-2 rounded-md border p-3">
          <Label className="flex flex-col">
            What was discussed
            <textarea value={callNote} onChange={(e) => setCallNote(e.target.value)} maxLength={2000} className={`${textareaClass} ${field} min-h-[60px]`} />
          </Label>
          <Label className="flex flex-col">
            Client’s reply (optional)
            <Input value={callReply} onChange={(e) => setCallReply(e.target.value)} maxLength={1000} className={field} />
          </Label>
          <div>
            <Button type="button" size="sm" onClick={logCall} disabled={pending}>
              Save call
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
