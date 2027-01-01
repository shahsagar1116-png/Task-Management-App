"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import type { TaskStatus } from "@/lib/tasks";
import { addComment, addDocument, addStep, changeStatus, type SimpleState } from "../actions";
import { textareaClass } from "../ui";
import { cn } from "@/lib/utils";

const field = "mt-1.5 font-normal leading-normal";

function Result({ state }: { state: SimpleState }) {
  if (state.error) return <Alert tone="error">{state.error}</Alert>;
  if (state.ok) return <Alert tone="success">{state.ok}</Alert>;
  return null;
}

type StepKind = "direct" | "review" | "sendback" | "file" | "waiting" | "na" | "note";
type Step = { to: TaskStatus; label: string; confirm: string; kind: StepKind; tone: "default" | "outline" | "ghost" };

/** The buttons for the moves this person can make now, most likely first. */
function stepsFor(current: TaskStatus, options: TaskStatus[], canClose: boolean, isMine: boolean): Step[] {
  const steps: Step[] = [];
  for (const to of options) {
    if (to === "in_progress") {
      if (current === "not_started") steps.push({ to, label: "Start work", confirm: "Start work", kind: "direct", tone: "default" });
      else if (current === "waiting_on_client")
        steps.push({ to, label: "Data received, resume work", confirm: "Resume work", kind: "direct", tone: "default" });
      else if (current === "ready_for_review")
        steps.push({ to, label: "Send back for correction", confirm: "Send back", kind: "sendback", tone: "outline" });
      else steps.push({ to, label: "Reopen task", confirm: "Reopen task", kind: "note", tone: "outline" });
    } else if (to === "waiting_on_client") {
      steps.push({ to, label: "Waiting on client", confirm: "Mark waiting on client", kind: "waiting", tone: "outline" });
    } else if (to === "ready_for_review") {
      const tone = canClose && isMine ? "outline" : "default";
      steps.push({ to, label: "Send for review", confirm: "Send for review", kind: "review", tone });
    } else if (to === "filed") {
      const fromReview = current === "ready_for_review";
      steps.push({
        to,
        label: fromReview ? "Approve and mark filed" : "Mark filed (no review)",
        confirm: "Mark filed",
        kind: "file",
        tone: fromReview || isMine ? "default" : "outline",
      });
    } else if (to === "not_applicable") {
      steps.push({ to, label: "Not applicable", confirm: "Mark not applicable", kind: "na", tone: "ghost" });
    }
  }
  const rank = { default: 0, outline: 1, ghost: 2 };
  return steps.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

export function NextStepForm({
  id,
  current,
  options,
  needsAck,
  ack,
  today,
  canClose,
  isMine,
  hint,
  reviewers,
  defaultReviewer,
  defaultFollowUp,
  stepsLeft,
}: {
  id: string;
  current: TaskStatus;
  options: TaskStatus[];
  needsAck: boolean;
  ack: string;
  today: string;
  canClose: boolean;
  isMine: boolean;
  hint: string;
  reviewers: { id: string; name: string }[];
  defaultReviewer: string;
  defaultFollowUp: string;
  /** Work steps still to do: the task cannot go for review or be filed until this is 0. */
  stepsLeft: number;
}) {
  const [state, action, pending] = useActionState<SimpleState, FormData>(changeStatus, {});
  const [open, setOpen] = useState<Step | null>(null);
  const steps = stepsFor(current, options, canClose, isMine);
  const blocked = (to: TaskStatus) => stepsLeft > 0 && (to === "ready_for_review" || to === "filed");
  const stepsNote = steps.some((st) => blocked(st.to))
    ? `${stepsLeft} step${stepsLeft === 1 ? " is" : "s are"} still to do. Tick ${stepsLeft === 1 ? "it" : "them"} or mark “Not needed” before ${
        current === "ready_for_review" ? "filing" : "sending for review or filing"
      }.`
    : null;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">{hint}</p>
      <Result state={state} />
      {stepsNote && <p className="text-sm font-medium text-amber-700">{stepsNote}</p>}
      {steps.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {steps.map((st) =>
            st.kind === "direct" ? (
              <form key={st.to} action={action}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="status" value={st.to} />
                <Button type="submit" variant={st.tone} disabled={pending}>
                  {pending ? "Saving…" : st.label}
                </Button>
              </form>
            ) : (
              <Button
                key={st.to}
                type="button"
                variant={open?.to === st.to ? "default" : st.tone}
                disabled={blocked(st.to)}
                aria-expanded={open?.to === st.to}
                onClick={() => setOpen(open?.to === st.to ? null : st)}
                className={cn(st.tone === "ghost" && open?.to !== st.to && "text-muted-foreground")}
              >
                {st.label}
              </Button>
            ),
          )}
        </div>
      )}

      {open && !blocked(open.to) && (
        <form
          key={open.to}
          action={action}
          className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4"
        >
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="status" value={open.to} />
          <div className="grid gap-3 sm:grid-cols-2">
            {open.kind === "review" && (
              <Label className="flex flex-col">
                Reviewer *
                <Select name="reviewer_id" required defaultValue={defaultReviewer} className={field}>
                  <option value="" disabled>
                    Choose who checks it
                  </option>
                  {reviewers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
                <span className="mt-1 text-xs font-normal text-muted-foreground">They get a notice to check it.</span>
              </Label>
            )}
            {open.kind === "waiting" && (
              <Label className="flex flex-col">
                Next follow-up date *
                <Input type="date" name="next_follow_up_on" required min={today} defaultValue={defaultFollowUp} className={field} />
              </Label>
            )}
            {open.kind === "file" && (
              <>
                <Label className="flex flex-col">
                  ARN / acknowledgement no. {needsAck ? "*" : "(if any)"}
                  <Input
                    name="acknowledgement_no"
                    required={needsAck}
                    defaultValue={ack}
                    maxLength={100}
                    placeholder="Paste from the filing acknowledgement"
                    className={`${field} font-mono`}
                  />
                </Label>
                <Label className="flex flex-col">
                  Filed on *
                  <Input type="date" name="completed_on" required defaultValue={today} max={today} className={field} />
                </Label>
              </>
            )}
            {open.kind === "na" && (
              <Label className="flex flex-col sm:col-span-2">
                Reason *
                <Input name="status_reason" required maxLength={500} placeholder="e.g. Client closed business" className={field} />
              </Label>
            )}
          </div>
          <Label className="flex flex-col">
            {open.kind === "sendback" ? "What needs correcting? *" : open.kind === "review" ? "Note for the reviewer (optional)" : "Comment (optional)"}
            <textarea
              name="comment"
              required={open.kind === "sendback"}
              maxLength={2000}
              placeholder={open.kind === "sendback" ? "e.g. ITC of Nov not matched with 2B, please recheck" : undefined}
              className={`${textareaClass} ${field} min-h-[60px]`}
            />
          </Label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : open.confirm}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export function CommentForm({ taskId }: { taskId: string }) {
  const [state, action, pending] = useActionState<SimpleState, FormData>(addComment, {});
  return (
    <form key={state.n ?? 0} action={action} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={taskId} />
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <textarea name="comment" required maxLength={2000} placeholder="Add a comment…" className={`${textareaClass} min-h-[60px]`} />
      <div>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Adding…" : "Add comment"}
        </Button>
      </div>
    </form>
  );
}

export function AddStepForm({ taskId }: { taskId: string }) {
  const [state, action, pending] = useActionState<SimpleState, FormData>(addStep, {});
  return (
    <form key={state.n ?? 0} action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="task_id" value={taskId} />
      <Input name="name" required maxLength={100} placeholder="Add a step to this task only" aria-label="New step" className="max-w-xs" />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Adding…" : "Add"}
      </Button>
      {state.error && <span className="text-sm text-destructive">{state.error}</span>}
    </form>
  );
}

export function AddDocumentForm({ taskId }: { taskId: string }) {
  const [state, action, pending] = useActionState<SimpleState, FormData>(addDocument, {});
  return (
    <form key={state.n ?? 0} action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="task_id" value={taskId} />
      <Input name="document_name" required maxLength={200} placeholder="Add a document to the checklist" className="max-w-xs" />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        Add
      </Button>
      {state.error && <span className="text-sm text-destructive">{state.error}</span>}
    </form>
  );
}
