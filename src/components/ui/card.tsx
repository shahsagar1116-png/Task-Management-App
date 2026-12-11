import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("min-w-0 rounded-2xl border border-slate-200/70 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_30px_-18px_rgba(15,23,42,0.18)]", className)}
      {...props}
    />
  );
}
export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1 p-5 pb-3 sm:px-6 sm:pt-6", className)} {...props} />;
}
export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-base font-semibold text-foreground", className)} {...props} />;
}
export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 pt-2 sm:px-6 sm:pb-6", className)} {...props} />;
}

/**
 * A card whose body opens and closes when its title is clicked (native
 * <details>, so it works on server-rendered pages without extra code).
 */
export function CollapsibleCard({
  title,
  extra,
  defaultOpen = false,
  className,
  children,
}: {
  title: React.ReactNode;
  extra?: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <details
      open={defaultOpen}
      className={cn(
        "group min-w-0 rounded-2xl border border-slate-200/70 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_30px_-18px_rgba(15,23,42,0.18)]",
        className,
      )}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-2xl px-5 py-4 hover:bg-slate-50/70 sm:px-6 [&::-webkit-details-marker]:hidden">
        <h2 className="shrink-0 text-base font-semibold text-foreground">{title}</h2>
        {extra && <span className="min-w-0 truncate text-sm font-normal text-muted-foreground">{extra}</span>}
        <svg
          aria-hidden
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="ml-auto shrink-0 text-slate-400 transition-transform group-open:rotate-180"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="px-5 pb-5 sm:px-6 sm:pb-6">{children}</div>
    </details>
  );
}
