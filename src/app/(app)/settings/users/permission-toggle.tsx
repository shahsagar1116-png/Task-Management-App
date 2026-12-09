"use client";

import { useFormStatus } from "react-dom";
import type { Permission, EditableRole } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { setRolePermission } from "./actions";

function Switch({ on, disabled, label }: { on: boolean; disabled: boolean; label: string }) {
  const { pending } = useFormStatus();
  const shown = pending ? !on : on;
  return (
    <button
      type="submit"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled || pending}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2",
        shown ? "bg-emerald-500" : "bg-slate-300",
        disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer",
        pending && "opacity-70",
      )}
    >
      <span
        className={cn(
          "inline-block size-5 rounded-full bg-white shadow transition-transform",
          shown ? "translate-x-5" : "translate-x-0.5",
        )}
      />
    </button>
  );
}

/** One Manager or Staff cell: a switch the partner clicks to allow or block. */
export function PermissionToggle({
  role,
  perm,
  on,
  offText,
  disabledReason,
  label,
}: {
  role: EditableRole;
  perm: Permission;
  on: boolean;
  offText?: string;
  disabledReason?: string;
  label: string;
}) {
  return (
    <form action={setRolePermission} className="inline-flex flex-col items-center gap-1" title={disabledReason}>
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="perm" value={perm} />
      <input type="hidden" name="allowed" value={String(!on)} />
      <Switch on={on} disabled={!!disabledReason} label={label} />
      {!on && offText && <span className="text-[11px] font-medium text-amber-700">{offText}</span>}
    </form>
  );
}
