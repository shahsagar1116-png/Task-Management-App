"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Spinner } from "@/components/ui/submit-button";

/** Menu link: highlighted for the page you are on, with a small spinner while it opens. */
export function NavLink({
  href,
  label,
  icon,
  compact = false,
}: {
  href: string;
  label: string;
  icon?: React.ReactNode;
  compact?: boolean;
}) {
  const path = usePathname();
  const active = path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={
        "group flex shrink-0 items-center gap-2.5 rounded-lg text-sm transition-colors " +
        (compact ? "px-2.5 py-1.5 " : "px-3 py-2 ") +
        (active
          ? "bg-indigo-50 font-semibold text-indigo-700"
          : "font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900")
      }
    >
      {icon && (
        <span className={active ? "text-indigo-600" : "text-slate-400 group-hover:text-slate-600"}>{icon}</span>
      )}
      <span className="whitespace-nowrap">{label}</span>
      <Pending />
    </Link>
  );
}

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className="ml-auto h-3 w-3" /> : null;
}
