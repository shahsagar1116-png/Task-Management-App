"use client";

import { useFormStatus } from "react-dom";
import { Button, type ButtonProps } from "@/components/ui/button";

/**
 * A form's submit button that greys out and shows "pendingText" the moment it
 * is clicked, so people see the save has started (and don't click twice).
 * Works inside forms rendered on the server.
 */
export function SubmitButton({ children, pendingText, disabled, ...props }: ButtonProps & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || disabled} aria-busy={pending} {...props}>
      {pending && <Spinner />}
      {pending && pendingText ? pendingText : children}
    </Button>
  );
}

export function Spinner({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`${className} inline-block animate-spin rounded-full border-2 border-current border-r-transparent`}
    />
  );
}

/** Tick box for a checklist item: flips at once on click while the save runs. */
export function CheckboxSubmit({ checked, disabled, label }: { checked: boolean; disabled?: boolean; label: string }) {
  const { pending } = useFormStatus();
  const shown = pending ? !checked : checked;
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-label={label}
      className={
        (shown
          ? "h-5 w-5 rounded border border-green-600 bg-green-600 text-xs text-white"
          : "h-5 w-5 rounded border border-input bg-background") + (pending ? " opacity-60" : "")
      }
    >
      {shown ? "✓" : ""}
    </button>
  );
}

/** Small text button (e.g. "Remove") that shows it is working once clicked. */
export function TextSubmit({ children, className, label }: { children: React.ReactNode; className?: string; label?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-label={label} className={className}>
      {pending ? "…" : children}
    </button>
  );
}
