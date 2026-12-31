"use client";

import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { updateUser, type ActionState } from "./actions";

/** One person in the Team list. "Edit" opens a small form under the row for the name and mobile. */
export function UserRow({
  user,
  isSelf,
  columns,
  children,
}: {
  user: { id: string; name: string; email: string; mobile: string | null; active: boolean };
  isSelf: boolean;
  /** Number of columns in the table, so the form can span all of them. */
  columns: number;
  /** The cells after the name. */
  children: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <tr className={cn(!user.active && "text-muted-foreground")}>
        <td className="py-2 pr-4">
          <div className="flex items-center gap-2">
            <span>
              {user.name}
              {isSelf && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-expanded={editing}
              aria-label={`Edit ${user.name}`}
              onClick={() => setEditing((v) => !v)}
            >
              Edit
            </Button>
          </div>
        </td>
        {children}
      </tr>
      {editing && (
        <tr>
          <td colSpan={columns} className="bg-slate-50 px-3 py-3">
            <EditForm user={user} onClose={() => setEditing(false)} />
          </td>
        </tr>
      )}
    </>
  );
}

function EditForm({
  user,
  onClose,
}: {
  user: { id: string; name: string; email: string; mobile: string | null };
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(updateUser, {});
  // Kept in state so a refused save does not wipe what was typed.
  const [name, setName] = useState(user.name);
  const [mobile, setMobile] = useState(user.mobile ?? "");
  useEffect(() => {
    if (state.message) onClose();
    // Only when a save comes back, not when the row redraws.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form
      action={action}
      className="flex max-w-xl flex-col gap-3"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !pending) onClose();
      }}
    >
      <input type="hidden" name="id" value={user.id} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex max-w-72 flex-1 flex-col gap-1.5">
          <Label htmlFor={`name-${user.id}`}>Name</Label>
          <Input
            id={`name-${user.id}`}
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            required
            autoFocus
          />
        </div>
        <div className="flex max-w-72 flex-1 flex-col gap-1.5">
          <Label htmlFor={`mobile-${user.id}`}>Mobile (optional)</Label>
          <Input
            id={`mobile-${user.id}`}
            name="mobile"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            inputMode="tel"
            placeholder="98xxxxxxxx"
          />
        </div>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        The email ({user.email}) is their login, so it cannot be changed here.
      </p>
    </form>
  );
}
