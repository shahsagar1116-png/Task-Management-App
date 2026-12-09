"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Spinner } from "@/components/ui/submit-button";

/** Menu link: highlighted for the page you are on, with a small spinner while it opens. */
export function NavLink({
  href,
  label,
  icon,
  dark = false,
}: {
  href: string;
  label: string;
  icon?: React.ReactNode;
  dark?: boolean;
}) {
  const path = usePathname();
  const active = path === href || path.startsWith(href + "/");
  const cls = dark
    ? active
      ? "bg-gradient-to-r from-indigo-500/25 to-indigo-500/5 font-semibold text-white ring-1 ring-inset ring-indigo-400/25"
      : "font-medium text-slate-400 hover:bg-white/[0.06] hover:text-white"
    : active
      ? "bg-indigo-50 font-semibold text-indigo-700"
      : "font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900";
  const iconCls = dark
    ? active
      ? "text-indigo-300"
      : "text-slate-500 group-hover:text-slate-300"
    : active
      ? "text-indigo-600"
      : "text-slate-400 group-hover:text-slate-600";
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={"group relative flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all " + cls}
    >
      {dark && active && <span aria-hidden className="absolute -left-3 top-2 bottom-2 w-1 rounded-r-full bg-indigo-400" />}
      {icon && <span className={iconCls}>{icon}</span>}
      <span className="whitespace-nowrap">{label}</span>
      <Pending />
    </Link>
  );
}

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className="ml-auto h-3 w-3" /> : null;
}
