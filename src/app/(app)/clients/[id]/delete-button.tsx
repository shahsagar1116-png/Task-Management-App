"use client";

import { SubmitButton } from "@/components/ui/submit-button";
import { setClientDeleted } from "../actions";

/** Partner only: archive (soft delete, with a confirm) or unarchive a client. */
export function DeleteClientButton({ id, name, deleted }: { id: string; name: string; deleted: boolean }) {
  return (
    <form
      action={setClientDeleted}
      onSubmit={(e) => {
        if (!deleted && !window.confirm(`Archive ${name}? Nothing is erased. A partner can bring it back any time from Clients > Show: Archived clients.`))
          e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="deleted" value={String(!deleted)} />
      <SubmitButton variant={deleted ? "default" : "destructive"} pendingText={deleted ? "Unarchiving…" : "Archiving…"}>
        {deleted ? "Unarchive client" : "Archive client"}
      </SubmitButton>
    </form>
  );
}
