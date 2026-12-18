"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { TAG_MAX_LENGTH } from "@/lib/clients";
import { clientTagHref } from "@/components/ui/tag";
import { addTags, removeTag, renameTag, type TagState } from "./actions";

export function AddTagsForm() {
  const [state, action, pending] = useActionState<TagState, FormData>(addTags, {});
  return (
    <form key={state.ok ? state.n : "add"} action={action} className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Input name="names" placeholder="e.g. ITR only, Family returns, NRI" className="min-w-[16rem] flex-1" autoFocus={!!state.ok} />
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add"}
        </Button>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.ok}</Alert>}
    </form>
  );
}

/** One tag: its name, how many clients have it, Rename and Remove. */
export function TagRow({ id, name, clients }: { id: string; name: string; clients: number }) {
  const [editing, setEditing] = useState(false);
  const [renameState, rename, renaming] = useActionState<TagState, FormData>(async (prev, fd) => {
    const r = await renameTag(prev, fd);
    if (r.ok) setEditing(false);
    return r;
  }, {});
  const [removeState, remove, removing] = useActionState<TagState, FormData>(removeTag, {});
  const error = renameState.error ?? removeState.error;

  return (
    <li className="flex flex-col gap-2 px-6 py-3">
      {editing ? (
        <form action={rename} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={id} />
          <Input name="name" defaultValue={name} maxLength={TAG_MAX_LENGTH} autoFocus className="w-64" aria-label="New name" />
          <Button type="submit" size="sm" disabled={renaming}>
            {renaming ? "Saving…" : "Save"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-sm font-medium text-indigo-700 ring-1 ring-inset ring-indigo-100">
            {name}
          </span>
          <Link href={clientTagHref(name)} className="text-sm text-muted-foreground hover:underline">
            {clients} client{clients === 1 ? "" : "s"}
          </Link>
          <span className="ml-auto flex gap-1">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)}>
              Rename
            </Button>
            <form
              action={remove}
              onSubmit={(e) => {
                const msg = clients
                  ? `Remove the tag "${name}"? It will also be taken off ${clients} client${clients === 1 ? "" : "s"}.`
                  : `Remove the tag "${name}"?`;
                if (!window.confirm(msg)) e.preventDefault();
              }}
            >
              <input type="hidden" name="id" value={id} />
              <Button type="submit" size="sm" variant="ghost" className="text-destructive" disabled={removing}>
                {removing ? "Removing…" : "Remove"}
              </Button>
            </form>
          </span>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </li>
  );
}
