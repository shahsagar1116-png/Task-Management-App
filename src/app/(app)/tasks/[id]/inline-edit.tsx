"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { EditableField } from "@/lib/tasks";
import { saveTaskField, type SimpleState } from "../actions";
import { textareaClass } from "../ui";

export type InlineInput =
  | { kind: "text"; value: string; placeholder?: string; mono?: boolean; required?: boolean; maxLength?: number }
  | { kind: "date"; value: string; min?: string; max?: string; required?: boolean }
  | { kind: "select"; value: string; options: { value: string; label: string }[] }
  | { kind: "textarea"; value: string; placeholder?: string };

function Pencil({ className }: { className?: string }) {
  return (
    <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

/**
 * Shows a task detail; click it (or the pencil) to change it right there.
 * Saving goes through saveTaskField, and the database records the change
 * in the task history.
 */
export function InlineEdit({
  taskId,
  field,
  label,
  input,
  children,
  className,
}: {
  taskId: string;
  field: EditableField;
  label: string;
  input: InlineInput;
  children: React.ReactNode;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<SimpleState, FormData>(saveTaskField, {});
  const lastN = useRef(state.n ?? 0);
  const ref = useRef<HTMLInputElement & HTMLSelectElement & HTMLTextAreaElement>(null);

  // Close the editor after a successful save.
  useEffect(() => {
    if ((state.n ?? 0) !== lastN.current) {
      lastN.current = state.n ?? 0;
      if (state.ok) setEditing(false);
    }
  }, [state]);
  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);

  if (!editing)
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        title={`Change ${label.toLowerCase()}`}
        aria-label={`Change ${label.toLowerCase()}`}
        className={cn(
          "group/edit -mx-1.5 -my-0.5 flex w-[calc(100%+0.75rem)] items-start gap-2 rounded-md px-1.5 py-0.5 text-left transition hover:bg-indigo-50/70",
          className,
        )}
      >
        <span className="min-w-0 flex-1 break-words">{children}</span>
        <Pencil className="mt-0.5 shrink-0 text-slate-300 transition group-hover/edit:text-indigo-500" />
      </button>
    );

  const common = { name: "value", ref, disabled: pending, "aria-label": label };
  return (
    <form
      action={action}
      className="flex flex-col gap-1.5"
      onKeyDown={(e) => {
        if (e.key === "Escape") setEditing(false);
      }}
    >
      <input type="hidden" name="id" value={taskId} />
      <input type="hidden" name="field" value={field} />
      {input.kind === "text" && (
        <Input
          {...common}
          defaultValue={input.value}
          placeholder={input.placeholder}
          required={input.required}
          maxLength={input.maxLength ?? 200}
          className={cn("h-9", input.mono && "font-mono")}
        />
      )}
      {input.kind === "date" && (
        <Input {...common} type="date" defaultValue={input.value} min={input.min} max={input.max} required={input.required} className="h-9" />
      )}
      {input.kind === "select" && (
        <Select {...common} defaultValue={input.value} className="h-9">
          {input.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      )}
      {input.kind === "textarea" && (
        <textarea {...common} defaultValue={input.value} placeholder={input.placeholder} maxLength={2000} className={cn(textareaClass, "min-h-[70px]")} />
      )}
      {state.error && <span className="text-xs text-destructive">{state.error}</span>}
      <div className="flex gap-1.5">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
