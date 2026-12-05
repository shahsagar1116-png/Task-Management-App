import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "flex h-10 sm:h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-base sm:text-sm shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors hover:border-slate-400/70 placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "flex h-10 sm:h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-base sm:text-sm shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors hover:border-slate-400/70 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-sm font-medium leading-none text-slate-700", className)} {...props} />;
}
