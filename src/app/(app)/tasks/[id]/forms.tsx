"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { PRIORITIES, PRIORITY_LABELS, TASK_STATUS_LABELS, type TaskStatus } from "@/lib/tasks";
import { addComment, addDocument, changeStatus, saveTaskDetails, type SimpleState } from "../actions";
import { textareaClass } from "../ui";

const field = "mt-1.5 font-normal leading-normal";

function Result({ state }: { state: SimpleState }) {
  if (state.error) return <Alert tone="error">{state.error}</Alert>;
  if (state.ok) return <Alert tone="success">{state.ok}</Alert>;
  return null;
}

export function StatusForm({
  id,
  current,
  options,
  needsAck,
  ack,
  today,
  canClose,
}: {
  id: string;
  current: TaskStatus;
  options: TaskStatus[];
  needsAck: boolean;
  ack: string;
  today: string;
  canClose: boolean;
}) {
  const [state, action, pending] = useActionState<SimpleState, FormData>(changeStatus, {});
  const [to, setTo] = useState<string>("");

  if (!options.length)
    return (
      <p className="text-sm text-muted-foreground">
        {current === "ready_for_review" && !canClose
          ? "Waiting for the reviewer to check it and mark it filed."
          : "No status change is available to you for this task."}
      </p>
    );

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <Result state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Label className="flex flex-col">
          Move to
          <Select name="status" required value={to} onChange={(e) => setTo(e.target.value)} className={field}>
            <option value="" disabled>
              Choose …
            </option>
            {options.map((s) => (
              <option key={s} value={s}>
                {current === "ready_for_review" && s === "in_progress"
                  ? "In progress (send back for correction)"
                  : (current === "filed" || current === "not_applicable") && s === "in_progress"
                    ? "In progress (reopen)"
                    : TASK_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </Label>
        {to === "waiting_on_client" && (
          <Label className="flex flex-col">
            Next follow-up date *
            <Input type="date" name="next_follow_up_on" required min={today} className={field} />
          </Label>
        )}
        {to === "filed" && (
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
        {to === "not_applicable" && (
          <Label className="flex flex-col">
            Reason *
            <Input name="status_reason" required maxLength={500} placeholder="e.g. Client closed business" className={field} />
          </Label>
        )}
      </div>
      {to && (
        <Label className="flex flex-col">
          Comment (optional)
          <textarea name="comment" maxLength={2000} className={`${textareaClass} ${field} min-h-[60px]`} />
        </Label>
      )}
      <div>
        <Button type="submit" disabled={pending || !to}>
          {pending ? "Saving…" : "Change status"}
        </Button>
      </div>
    </form>
  );
}

type DetailValues = {
  title: string;
  due_date: string;
  priority: string;
  remarks: string;
  acknowledgement_no: string;
  assigned_to: string;
  reviewer_id: string;
  next_follow_up_on: string | null;
  completed_on: string | null; // set only for a filed task
  needs_ack: boolean;
};

export function DetailsForm({
  id,
  canAssign,
  canClose,
  dueLocked,
  today,
  values: v,
  assignees,
  reviewers,
}: {
  id: string;
  canAssign: boolean;
  canClose: boolean;
  dueLocked: boolean;
  today: string;
  values: DetailValues;
  assignees: { id: string; name: string }[];
  reviewers: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<SimpleState, FormData>(saveTaskDetails, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <Result state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Label className="flex flex-col sm:col-span-2">
          Title
          <Input name="title" required defaultValue={v.title} maxLength={200} className={field} />
        </Label>
        {canAssign && (
          <>
            <Label className="flex flex-col">
              Assigned to
              <Select name="assigned_to" defaultValue={v.assigned_to} className={field}>
                <option value="">Not assigned</option>
                {assignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Label>
            <Label className="flex flex-col">
              Reviewer
              <Select name="reviewer_id" defaultValue={v.reviewer_id} className={field}>
                <option value="">None</option>
                {reviewers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Label>
          </>
        )}
        <Label className="flex flex-col">
          Due date
          {dueLocked ? (
            <>
              <input type="hidden" name="due_date" value={v.due_date} />
              <Input type="date" value={v.due_date} disabled className={field} />
              <span className="mt-1 text-xs font-normal text-muted-foreground">Set by the due-date calendar.</span>
            </>
          ) : (
            <Input type="date" name="due_date" defaultValue={v.due_date} className={field} />
          )}
        </Label>
        <Label className="flex flex-col">
          Priority
          <Select name="priority" defaultValue={v.priority} className={field}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </Select>
        </Label>
        {v.next_follow_up_on !== null && (
          <Label className="flex flex-col">
            Next follow-up date
            <Input type="date" name="next_follow_up_on" defaultValue={v.next_follow_up_on} required className={field} />
          </Label>
        )}
        <Label className="flex flex-col">
          ARN / acknowledgement no.{v.completed_on !== null && v.needs_ack ? " *" : ""}
          <Input
            name="acknowledgement_no"
            defaultValue={v.acknowledgement_no}
            required={v.completed_on !== null && v.needs_ack}
            readOnly={v.completed_on !== null && !canClose}
            maxLength={100}
            className={`${field} font-mono`}
          />
        </Label>
        {v.completed_on !== null && canClose && (
          <Label className="flex flex-col">
            Filed on
            <Input type="date" name="completed_on" defaultValue={v.completed_on} required max={today} className={field} />
          </Label>
        )}
        <Label className="flex flex-col sm:col-span-2">
          Remarks
          <textarea name="remarks" defaultValue={v.remarks} maxLength={2000} className={`${textareaClass} ${field}`} />
        </Label>
      </div>
      <div>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Saving…" : "Save details"}
        </Button>
      </div>
    </form>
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
