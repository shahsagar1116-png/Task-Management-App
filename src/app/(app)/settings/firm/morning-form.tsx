"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { saveMorningSettings, sendMorningNow, type MorningState } from "./actions";

export function MorningForm({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState<MorningState, FormData>(saveMorningSettings, {});
  const [sendState, send, sending] = useActionState<MorningState>(sendMorningNow, {});
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4">
        {state.error && <Alert tone="error">{state.error}</Alert>}
        {state.message && <Alert tone="success">{state.message}</Alert>}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="enabled" defaultChecked={enabled} /> Send the 8 AM emails every day
        </label>
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
      <form action={send} className="flex flex-col gap-2 border-t pt-4">
        {sendState.error && <Alert tone="error">{sendState.error}</Alert>}
        {sendState.message && <Alert tone="success">{sendState.message}</Alert>}
        <p className="text-sm text-muted-foreground">
          To check what the emails look like, send today&apos;s emails now. People may get them a second time at 8 AM.
        </p>
        <div>
          <Button type="submit" variant="outline" disabled={sending}>
            {sending ? "Sending…" : "Send today’s emails now"}
          </Button>
        </div>
      </form>
    </div>
  );
}
