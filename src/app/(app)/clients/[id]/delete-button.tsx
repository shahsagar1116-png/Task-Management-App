"use client";

import { SubmitButton } from "@/components/ui/submit-button";
import { setClientDeleted } from "../actions";

/** Partner only: soft delete (with a confirm) or restore a client. */
export function DeleteClientButton({ id, name, deleted }: { id: string; name: string; deleted: boolean }) {
  return (
    <form
      action={setClientDeleted}
      onSubmit={(e) => {
        if (!deleted && !window.confirm(`Delete ${name}? A partner can restore it later from Clients > Show: Deleted clients.`))
          e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="deleted" value={String(!deleted)} />
      <SubmitButton variant={deleted ? "default" : "destructive"} pendingText={deleted ? "Restoring…" : "Deleting…"}>
        {deleted ? "Restore client" : "Delete client"}
      </SubmitButton>
    </form>
  );
}
