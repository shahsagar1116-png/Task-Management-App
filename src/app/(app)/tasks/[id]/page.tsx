import Link from "next/link";
import { complianceForMessage, gstinName, type GstinInfo } from "@/lib/gst";
import { notFound } from "next/navigation";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { todayIst } from "@/lib/compliance";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  REVIEWER_STATUSES,
  TASK_STATUS_LABELS,
  addDays,
  dayCount,
  daysBetween,
  isClosed,
  istDate,
  isPriority,
  isTaskStatus,
  nextStatuses,
  stageAge,
  type EditableField,
  type Priority,
  type TaskStatus,
} from "@/lib/tasks";
import { Card, CardContent, CardHeader, CardTitle, CollapsibleCard } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { CheckboxSubmit, SubmitButton, TextSubmit } from "@/components/ui/submit-button";
import { userOptions } from "../query";
import { DueDate, PriorityBadge, StageAge, StatusBadge, TaskProgress } from "../ui";
import { Avatar, Person } from "@/components/ui/avatar";
import { stepsText, type StepState } from "@/lib/steps";
import { removeDocument, removeStep, setStepState, setTaskDeleted, toggleDocument } from "../actions";
import { AddDocumentForm, AddStepForm, CommentForm, NextStepForm } from "./forms";
import { InlineEdit, type InlineInput } from "./inline-edit";
import { FollowUpPanel } from "./followup-panel";
import { templatesForSending } from "@/lib/followups-db";
import { emailConfigured, emailTestMode } from "@/lib/email";
import { CHANNEL_LABELS, isEmail, whatsappNumber, type MessageData } from "@/lib/followups";

export const metadata = { title: "Task" };

type Task = {
  id: string;
  title: string;
  period_label: string | null;
  status: TaskStatus;
  priority: Priority;
  due_date: string | null;
  completed_on: string | null;
  acknowledgement_no: string | null;
  remarks: string | null;
  assigned_to: string | null;
  reviewer_id: string | null;
  client_id: string | null;
  compliance_type_id: string | null;
  gstin: string | null;
  source: "recurring" | "manual";
  next_follow_up_on: string | null;
  status_reason: string | null;
  status_changed_at: string | null;
  is_deleted: boolean;
  created_at: string;
  clients: {
    name: string;
    client_code: string | null;
    contact_person: string | null;
    email: string | null;
    mobile: string | null;
    whatsapp_number: string | null;
    gstins: string[];
    gstin_info: GstinInfo;
    default_reviewer_id: string | null;
    client_compliances: { compliance_type_id: string; reviewer_id: string | null; active: boolean; is_deleted: boolean }[];
  } | null;
  compliance_types: { name: string; requires_ack: boolean } | null;
};

type Activity = {
  id: string;
  user_id: string | null;
  action: string;
  old_value: string | null;
  new_value: string | null;
  comment: string | null;
  at: string;
};

const ACTION_LABELS: Record<string, string> = {
  created: "created the task",
  status_change: "changed the status",
  comment: "commented",
  reassigned: "reassigned the task",
  due_date_change: "changed the due date",
  reviewer_change: "changed the reviewer",
  title_change: "renamed the task",
  priority_change: "changed the priority",
  remarks_change: "changed the remarks",
  ack_change: "corrected the ARN",
  filed_on_change: "corrected the filing date",
  deleted: "archived the task",
  restored: "unarchived the task",
  step_done: "ticked a step",
  step_not_needed: "marked a step not needed",
  step_pending: "unticked a step",
  step_added: "added a step",
  step_removed: "removed a step",
};

function istTime(at: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: true }).format(
    new Date(at),
  );
}

export default async function TaskPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; error?: string }>;
}) {
  // The login check and every query below run at the same time (one wait, not
  // two or three in a row). Row Level Security still decides what comes back.
  const sessionP = requireSession();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const taskP = supabase
    .from("tasks")
    .select(
      "id, title, period_label, status, priority, due_date, completed_on, acknowledgement_no, remarks, assigned_to, reviewer_id, client_id, compliance_type_id, gstin, source, next_follow_up_on, status_reason, status_changed_at, is_deleted, created_at, clients(name, client_code, contact_person, email, mobile, whatsapp_number, gstins, gstin_info, default_reviewer_id, client_compliances(compliance_type_id, reviewer_id, active, is_deleted)), compliance_types(name, requires_ack)",
    )
    .eq("id", id)
    .maybeSingle<Task>();

  const [session, { data: t }, users, { data: docs }, { data: activity }, { data: followUps }, templates, { data: steps }] = await Promise.all([
    sessionP,
    taskP,
    userOptions(),
    supabase
      .from("task_documents")
      .select("id, document_name, received, received_on")
      .eq("task_id", id)
      .eq("is_deleted", false)
      .order("created_at")
      .order("document_name")
      .returns<{ id: string; document_name: string; received: boolean; received_on: string | null }[]>(),
    supabase
      .from("task_activity")
      .select("id, user_id, action, old_value, new_value, comment, at")
      .eq("task_id", id)
      .eq("is_deleted", false)
      .order("at", { ascending: false })
      .limit(200)
      .returns<Activity[]>(),
    supabase
      .from("follow_ups")
      .select("id, channel, message, sent_by, sent_to, sent_on, client_response, next_follow_up_on")
      .eq("task_id", id)
      .eq("is_deleted", false)
      .order("sent_on", { ascending: false })
      .returns<
        {
          id: string;
          channel: string;
          message: string | null;
          sent_by: string | null;
          sent_to: string | null;
          sent_on: string;
          client_response: string | null;
          next_follow_up_on: string | null;
        }[]
      >(),
    templatesForSending(supabase),
    supabase
      .from("task_steps")
      .select("id, name, state, done_by, done_at")
      .eq("task_id", id)
      .eq("is_deleted", false)
      .order("position")
      .order("created_at")
      .returns<{ id: string; name: string; state: StepState; done_by: string | null; done_at: string | null }[]>(),
  ]);
  const canAssign = can(session, "tasks_assign");
  const canClose = can(session, "tasks_close");
  const canArchive = can(session, "tasks_archive");
  // Row Level Security hides other people's tasks unless "see all tasks" is ticked or this person reviews them.
  if (!t || (t.is_deleted && !canArchive)) notFound();
  const name = new Map(users.map((u) => [u.id, u.name]));
  const active = users.filter((u) => u.active);
  const today = todayIst();
  const pending = (docs ?? []).filter((d) => !d.received).length;
  const canEdit = !t.is_deleted;
  const pendingDocs = (docs ?? []).filter((d) => !d.received).map((d) => d.document_name);
  const messageData: MessageData = {
    client_name: t.clients?.name ?? "",
    contact_person: t.clients?.contact_person,
    compliance: complianceForMessage(t.compliance_types?.name ?? null, t.gstin, t.clients?.gstins ?? []),
    period: t.period_label,
    gstin: t.gstin,
    due_date: t.due_date,
    documents: pendingDocs,
    task_title: t.title,
    firm_name: session.firmName,
  };
  const stage = stageAge(t.status, t.status_changed_at, today);
  const isMine = t.assigned_to === session.user.id;
  // The reviewer can look and comment while the work is going on, and change
  // the task from Ready for review onwards (the database enforces the same).
  const canWork =
    canEdit &&
    (isMine || can(session, "tasks_all") || (t.reviewer_id === session.user.id && REVIEWER_STATUSES.includes(t.status)));
  // Steps are locked once the task is closed (the database enforces the same).
  const canStep = canWork && !isClosed(t.status);
  const stepsLeft = (steps ?? []).filter((s) => s.state === "pending").length;
  const stepsDone = (steps ?? []).filter((s) => s.state === "done").length;
  const reviewers = active.filter((u) => u.role !== "staff");
  // The task's reviewer, else the compliance's for this client, else the
  // client's, else the first partner (task_reviewer in the database).
  const complianceReviewer = t.clients?.client_compliances.find(
    (m) => m.compliance_type_id === t.compliance_type_id && m.active && !m.is_deleted,
  )?.reviewer_id;
  const defaultReviewer =
    [t.reviewer_id, complianceReviewer, t.clients?.default_reviewer_id].find((r) => r && reviewers.some((u) => u.id === r)) ??
    reviewers.find((u) => u.role === "partner")?.id ??
    reviewers[0]?.id ??
    "";
  const who = (uid: string | null) => (uid ? (uid === session.user.id ? "you" : (name.get(uid) ?? "someone")) : "");

  // Sent back from review: show the reviewer's note at the top until the task moves on.
  const lastMove = (activity ?? []).find((a) => a.action === "status_change");
  const sentBack =
    t.status === "in_progress" && lastMove?.old_value === "ready_for_review" && lastMove.new_value === "in_progress"
      ? {
          by: who(lastMove.user_id) || "The reviewer",
          on: lastMove.at,
          // The list is newest first: the note is the first comment after the move, not a later one.
          note: (activity ?? []).findLast(
            (a) =>
              a.action === "comment" &&
              a.user_id === lastMove.user_id &&
              Date.parse(a.at) >= Date.parse(lastMove.at) &&
              Date.parse(a.at) - Date.parse(lastMove.at) < 120_000,
          )?.comment,
        }
      : null;

  const since = t.status_changed_at ? formatDate(istDate(t.status_changed_at)) : null;
  const late = t.due_date && t.due_date < today ? ` It is ${dayCount(daysBetween(t.due_date, today))} past the due date.` : "";
  const hint = (() => {
    if (canEdit && !canWork)
      return `${TASK_STATUS_LABELS[t.status]}${t.assigned_to ? ` with ${who(t.assigned_to)}` : ""}. You are the reviewer: you will get a notice when it is ready for you to check. You can add comments until then.${late}`;
    switch (t.status) {
      case "not_started":
        return `Not started yet${t.assigned_to ? ` (assigned to ${who(t.assigned_to)})` : ", and nobody is assigned"}.${late}`;
      case "waiting_on_client":
        return `Waiting on the client${since ? ` since ${since}` : ""}. ${pending ? `${pending} document${pending === 1 ? "" : "s"} still pending` : "All documents on the checklist are received"}${t.next_follow_up_on ? `; next follow-up ${formatDate(t.next_follow_up_on)}` : ""}.${late}`;
      case "in_progress":
        return canClose && isMine
          ? `In progress. When done, mark it filed yourself or send it to someone for review.${late}`
          : `In progress${t.assigned_to ? ` with ${who(t.assigned_to)}` : ""}. When the work is ready, send it for review.${late}`;
      case "ready_for_review":
        return canClose && (!t.reviewer_id || t.reviewer_id === session.user.id)
          ? `Waiting for your review${since ? ` since ${since}` : ""}. Check the work, then approve and mark it filed, or send it back with a note.`
          : `Sent for review${t.reviewer_id ? ` to ${who(t.reviewer_id)}` : ""}${since ? ` on ${since}` : ""}. You will get a notice if it comes back.`;
      case "filed":
        return `Filed${t.completed_on ? ` on ${formatDate(t.completed_on)}` : ""}${t.acknowledgement_no ? `, ARN ${t.acknowledgement_no}` : ""}. Nothing more to do.`;
      case "not_applicable":
        return `Marked not applicable${t.status_reason ? `: ${t.status_reason}` : ""}.`;
    }
  })();

  const clientEmail = isEmail(t.clients?.email) ? t.clients!.email!.trim() : null;
  const clientWhatsapp = whatsappNumber(t.clients?.whatsapp_number || t.clients?.mobile);

  const show = (action: string, v: string | null) => {
    if (!v) return "—";
    if (action === "status_change" || action === "created") return isTaskStatus(v) ? TASK_STATUS_LABELS[v] : v;
    if (action === "reassigned") return name.get(v) ?? "someone";
    if (action === "reviewer_change") return name.get(v) ?? "someone";
    if (action === "due_date_change" || action === "filed_on_change") return formatDate(v);
    if (action === "priority_change" && isPriority(v)) return PRIORITY_LABELS[v];
    return v;
  };

  // Click-to-edit details: each change is saved at once and recorded in the history.
  const dueLocked = !canAssign && t.source === "recurring";
  const person = (uid: string | null, empty: string) => (uid ? <Person name={name.get(uid) ?? ""} /> : <span className="text-muted-foreground">{empty}</span>);
  const edit = (ok: boolean, field: EditableField, label: string, input: InlineInput, shown: React.ReactNode) =>
    canWork && ok ? (
      <InlineEdit taskId={t.id} field={field} label={label} input={input}>
        {shown}
      </InlineEdit>
    ) : (
      shown
    );
  const peopleOptions = (list: typeof active, empty: string) => [
    { value: "", label: empty },
    ...list.map((u) => ({ value: u.id, label: u.name })),
  ];
  const showAck = !!t.acknowledgement_no || t.status === "filed" || t.status === "ready_for_review";
  const facts: [string, React.ReactNode][] = [
    ["Client", t.client_id ? <Link key="c" href={`/clients/${t.client_id}`} className="text-primary hover:underline">{t.clients?.name}</Link> : "—"],
    ["Compliance", t.compliance_types?.name ?? "Other work"],
    ["Period", t.period_label ?? "—"],
    ...(t.gstin
      ? [
          [
            "GSTIN",
            <span key="g">
              <span className="font-mono">{t.gstin}</span>
              {gstinName(t.gstin, t.clients?.gstin_info) !== t.gstin && (
                <span className="ml-1.5 text-xs text-muted-foreground">{gstinName(t.gstin, t.clients?.gstin_info)}</span>
              )}
            </span>,
          ] as [string, React.ReactNode],
        ]
      : []),
    [
      "Due date",
      edit(!dueLocked, "due_date", "Due date", { kind: "date", value: t.due_date ?? "" }, <DueDate due={t.due_date} status={t.status} today={today} />),
    ],
    [
      "Assigned to",
      edit(canAssign, "assigned_to", "Assigned to", { kind: "select", value: t.assigned_to ?? "", options: peopleOptions(active, "Not assigned") }, person(t.assigned_to, "Not assigned")),
    ],
    [
      "Reviewer",
      edit(canAssign, "reviewer_id", "Reviewer", { kind: "select", value: t.reviewer_id ?? "", options: peopleOptions(reviewers, "None") }, person(t.reviewer_id, "None")),
    ],
    [
      "Priority",
      edit(
        true,
        "priority",
        "Priority",
        { kind: "select", value: t.priority, options: PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] })) },
        PRIORITY_LABELS[t.priority],
      ),
    ],
    ...(t.status === "waiting_on_client"
      ? [
          [
            "Next follow-up",
            edit(true, "next_follow_up_on", "Next follow-up date", { kind: "date", value: t.next_follow_up_on ?? "", min: today, required: true }, formatDate(t.next_follow_up_on)),
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(t.completed_on
      ? [
          [
            t.status === "filed" ? "Filed on" : "Completed on",
            edit(t.status === "filed" && canClose, "completed_on", "Filed on", { kind: "date", value: t.completed_on, max: today, required: true }, formatDate(t.completed_on)),
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(showAck
      ? [
          [
            "ARN / Ack. no.",
            edit(
              t.status !== "filed" || canClose,
              "acknowledgement_no",
              "ARN / acknowledgement no.",
              { kind: "text", value: t.acknowledgement_no ?? "", mono: true, maxLength: 100, required: t.status === "filed" && !!t.compliance_types?.requires_ack, placeholder: "Paste from the filing acknowledgement" },
              t.acknowledgement_no ? <span className="font-mono">{t.acknowledgement_no}</span> : <span className="text-muted-foreground">—</span>,
            ),
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(t.status === "not_applicable" ? [["Reason", t.status_reason] as [string, React.ReactNode]] : []),
    ["Source", t.source === "recurring" ? "Created automatically" : "Added by hand"],
    [
      "Remarks",
      edit(
        true,
        "remarks",
        "Remarks",
        { kind: "textarea", value: t.remarks ?? "", placeholder: "Notes for the team" },
        t.remarks ? <span className="whitespace-pre-wrap">{t.remarks}</span> : <span className="text-muted-foreground">Add remarks</span>,
      ),
    ],
  ];

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-3xl border border-slate-200/70 bg-card p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_30px_-18px_rgba(15,23,42,0.18)] sm:p-5">
        <div className="flex flex-col items-start gap-4 sm:flex-row">
          <Avatar name={t.clients?.name ?? t.title} size="xl" square className="hidden sm:inline-flex" />
          <div className="min-w-0 flex-1">
            <Link href="/tasks" className="text-sm text-muted-foreground hover:text-indigo-600">
              ← Tasks
            </Link>
            <h1 className="mt-0.5 text-[1.5rem] font-semibold leading-tight tracking-tight text-slate-900 sm:text-[1.65rem]">
              {canWork ? (
                <InlineEdit taskId={t.id} field="title" label="Title" input={{ kind: "text", value: t.title, required: true }} className="w-auto max-w-full items-center">
                  {t.title}
                </InlineEdit>
              ) : (
                t.title
              )}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <StatusBadge status={t.status} /> <PriorityBadge priority={t.priority} />
              <StageAge stage={stage} status={t.status} long />
              {t.clients?.name && <span>{t.clients.name}</span>}
            </div>
          </div>
        {canArchive && (
          <form action={setTaskDeleted} className="sm:ml-auto">
            <input type="hidden" name="id" value={t.id} />
            <input type="hidden" name="deleted" value={String(!t.is_deleted)} />
            <SubmitButton variant={t.is_deleted ? "default" : "outline"} pendingText={t.is_deleted ? "Unarchiving…" : "Archiving…"}>
              {t.is_deleted ? "Unarchive task" : "Archive task"}
            </SubmitButton>
          </form>
        )}
        </div>
        <div className="mt-4 border-t border-slate-100 pt-4">
          <TaskProgress status={t.status} />
        </div>
      </section>

      {sp.created && <Alert tone="success">Task created.</Alert>}
      {sp.error && <Alert tone="error">{sp.error}</Alert>}
      {sentBack && (
        <Alert tone="error">
          <span className="font-medium">Sent back for correction</span> by {sentBack.by} on {formatDate(istDate(sentBack.on))}
          {sentBack.note ? (
            <>
              : <span className="whitespace-pre-wrap">“{sentBack.note}”</span>
            </>
          ) : (
            "."
          )}
        </Alert>
      )}
      {t.is_deleted && <Alert tone="error">This task is archived. Click “Unarchive task” to bring it back.</Alert>}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-4">
          {canEdit && (
            <Card className="border-indigo-200/80 ring-1 ring-indigo-100">
              <CardHeader>
                <CardTitle>Next step</CardTitle>
              </CardHeader>
              <CardContent>
                <NextStepForm
                  key={t.status}
                  id={t.id}
                  current={t.status}
                  options={canWork ? nextStatuses(t.status, canClose) : []}
                  needsAck={!!t.compliance_types?.requires_ack}
                  ack={t.acknowledgement_no ?? ""}
                  today={today}
                  canClose={canClose}
                  isMine={isMine}
                  hint={hint}
                  reviewers={reviewers.map((u) => ({ id: u.id, name: u.id === session.user.id ? `${u.name} (you)` : u.name }))}
                  defaultReviewer={defaultReviewer}
                  defaultFollowUp={addDays(today, 3)}
                  stepsLeft={stepsLeft}
                />
              </CardContent>
            </Card>
          )}

          {((steps ?? []).length > 0 || canStep) && (
            <CollapsibleCard
              title="Steps"
              extra={(steps ?? []).length === 0 ? "none" : (stepsText(stepsDone + stepsLeft, stepsDone) ?? "none needed")}
              defaultOpen={(steps ?? []).length > 0}
            >
              <div className="flex flex-col gap-3">
                {(steps ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Split this task into smaller jobs to tick off. To have the same steps every time, set them on the compliance type.
                  </p>
                ) : (
                  <ul className="divide-y text-sm">
                    {(steps ?? []).map((s) => (
                      <li key={s.id} className="flex items-center gap-3 py-2">
                        <form action={setStepState} className="flex">
                          <input type="hidden" name="step_id" value={s.id} />
                          <input type="hidden" name="task_id" value={t.id} />
                          <input type="hidden" name="state" value={s.state === "done" ? "pending" : "done"} />
                          <CheckboxSubmit
                            checked={s.state === "done"}
                            disabled={!canStep}
                            label={s.state === "done" ? `Untick ${s.name}` : `Mark ${s.name} done`}
                          />
                        </form>
                        <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                          <span className={s.state === "pending" ? "" : "text-muted-foreground line-through"}>{s.name}</span>
                          {s.state !== "pending" && (
                            <span className="block text-xs text-muted-foreground sm:ml-auto sm:text-right">
                              {s.state === "done" ? "Done" : "Not needed"}
                              {s.done_by && ` · ${name.get(s.done_by) ?? "Someone"}`}
                              {s.done_at && ` · ${formatDate(istDate(s.done_at))} ${istTime(s.done_at)}`}
                            </span>
                          )}
                        </div>
                        {canStep && s.state !== "done" && (
                          <form action={setStepState} className="flex">
                            <input type="hidden" name="step_id" value={s.id} />
                            <input type="hidden" name="task_id" value={t.id} />
                            <input type="hidden" name="state" value={s.state === "pending" ? "not_needed" : "pending"} />
                            <TextSubmit
                              className="whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 hover:border-indigo-200 hover:text-indigo-600"
                              label={s.state === "pending" ? `Mark ${s.name} not needed` : `${s.name} is needed after all`}
                            >
                              {s.state === "pending" ? "Mark not needed" : "Undo"}
                            </TextSubmit>
                          </form>
                        )}
                        {canArchive && canStep && (
                          <form action={removeStep} className="flex">
                            <input type="hidden" name="step_id" value={s.id} />
                            <input type="hidden" name="task_id" value={t.id} />
                            <TextSubmit className="text-xs text-muted-foreground hover:text-destructive" label={`Remove ${s.name}`}>
                              Remove
                            </TextSubmit>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {canStep && <AddStepForm taskId={t.id} />}
              </div>
            </CollapsibleCard>
          )}

          <Card className="lg:hidden">
            <CardHeader className="pb-2">
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-2.5 text-sm">
                {facts.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="min-w-0 break-words">{v || "—"}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                Documents{" "}
                {(docs ?? []).length > 0 && (
                  <span className="text-sm font-normal text-muted-foreground">
                    {pending === 0 ? "all received" : `${pending} pending`}
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {(docs ?? []).length === 0 && <p className="text-sm text-muted-foreground">No documents on the checklist.</p>}
              <ul className="divide-y text-sm">
                {(docs ?? []).map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-1.5">
                    <form action={toggleDocument}>
                      <input type="hidden" name="doc_id" value={d.id} />
                      <input type="hidden" name="task_id" value={t.id} />
                      <input type="hidden" name="received" value={String(!d.received)} />
                      <CheckboxSubmit
                        checked={d.received}
                        disabled={!canWork}
                        label={d.received ? `Mark ${d.document_name} not received` : `Mark ${d.document_name} received`}
                      />
                    </form>
                    <span className={d.received ? "text-muted-foreground line-through" : ""}>{d.document_name}</span>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {d.received ? `Received ${formatDate(d.received_on)}` : "Pending"}
                    </span>
                    {canArchive && canWork && (
                      <form action={removeDocument}>
                        <input type="hidden" name="doc_id" value={d.id} />
                        <input type="hidden" name="task_id" value={t.id} />
                        <TextSubmit className="text-xs text-muted-foreground hover:text-destructive" label={`Remove ${d.document_name}`}>
                          Remove
                        </TextSubmit>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
              {canWork && <AddDocumentForm taskId={t.id} />}
            </CardContent>
          </Card>

          {canWork && t.client_id && (
            <CollapsibleCard
              title="Request documents"
              extra={pendingDocs.length ? `${pendingDocs.length} pending on the checklist` : "nothing pending on the checklist"}
              defaultOpen={pendingDocs.length > 0 && ["not_started", "waiting_on_client", "in_progress"].includes(t.status)}
            >
                <FollowUpPanel
                  key={pendingDocs.join("|")} // not the status: moving it would wipe the "Email sent" message
                  taskId={t.id}
                  templates={templates}
                  data={messageData}
                  whatsapp={clientWhatsapp}
                  email={clientEmail}
                  emailReady={emailConfigured()}
                  testMode={emailTestMode("client")}
                  today={today}
                  defaultNext={t.status === "waiting_on_client" && t.next_follow_up_on && t.next_follow_up_on > today ? t.next_follow_up_on : addDays(today, 3)}
                  canSetWaiting={t.status === "not_started" || t.status === "in_progress"}
                  isWaiting={t.status === "waiting_on_client"}
                />
            </CollapsibleCard>
          )}

          <CollapsibleCard
            title="Follow-up history"
            extra={(followUps ?? []).length ? `${(followUps ?? []).length} logged` : "none yet"}
          >
              {(followUps ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No follow-ups yet.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {(followUps ?? []).map((f) => (
                    <li key={f.id} className="py-2">
                      <div className="text-xs text-muted-foreground">
                        {formatDate(f.sent_on)} {istTime(f.sent_on)} · {CHANNEL_LABELS[f.channel as keyof typeof CHANNEL_LABELS] ?? f.channel}
                        {f.sent_to ? ` to ${f.sent_to}` : ""} · {f.sent_by ? (name.get(f.sent_by) ?? "Someone") : "Automatic reminder"}
                        {f.next_follow_up_on ? ` · next follow-up ${formatDate(f.next_follow_up_on)}` : ""}
                      </div>
                      {f.message && <p className="whitespace-pre-wrap">{f.message}</p>}
                      {f.client_response && <p className="text-muted-foreground">Client: {f.client_response}</p>}
                    </li>
                  ))}
                </ul>
              )}
          </CollapsibleCard>

        </div>

        <div className="flex flex-col gap-4">
          <Card className="hidden lg:block">
            <CardHeader className="pb-2">
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-2.5 text-sm">
                {facts.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="min-w-0 break-words">{v || "—"}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

        <Card>
          <CardHeader>
            <CardTitle>Comments and history</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {canEdit && <CommentForm taskId={t.id} />}
            <ol className="flex flex-col gap-3 text-sm">
              {(activity ?? []).map((a) => (
                <li key={a.id} className={a.action === "comment" ? "rounded-lg bg-muted p-2" : "border-l-2 pl-2"}>
                  <div className="text-xs text-muted-foreground">
                    {formatDate(a.at)} {istTime(a.at)} · <span className="font-medium text-foreground">{a.user_id ? (name.get(a.user_id) ?? "Someone") : "System"}</span>{" "}
                    {ACTION_LABELS[a.action] ?? a.action}
                  </div>
                  {a.action === "comment" ? (
                    <p className="mt-1 whitespace-pre-wrap">{a.comment}</p>
                  ) : a.action === "created" || a.action === "deleted" || a.action === "restored" ? null : a.action.startsWith("step_") ? (
                    <p className="mt-0.5 font-medium">{a.new_value}</p>
                  ) : a.action === "remarks_change" ? (
                    <p className="mt-0.5 whitespace-pre-wrap">{a.new_value ? `“${a.new_value}”` : "Remarks cleared"}</p>
                  ) : (
                    <p className="mt-0.5">
                      {show(a.action, a.old_value)} → <span className="font-medium">{show(a.action, a.new_value)}</span>
                      {a.comment && <span className="block text-xs text-muted-foreground">{a.comment}</span>}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        </div>
      </div>
    </div>
  );
}
