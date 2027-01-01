"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Spinner } from "@/components/ui/submit-button";
import { useSidebar } from "./sidebar";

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
  // Only the dark desktop side menu can be made narrow; then just the icon shows.
  const narrow = useSidebar().collapsed && dark;
  const active = path === href || path.startsWith(href + "/");
  const cls = dark
    ? active
      ? "bg-white/[0.13] font-semibold text-white"
      : "font-medium text-white/75 hover:bg-white/[0.07] hover:text-white"
    : active
      ? "bg-indigo-50 font-semibold text-indigo-700"
      : "font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900";
  const iconCls = dark
    ? active
      ? "text-brand-green"
      : "text-white/60 group-hover:text-white/90"
    : active
      ? "text-indigo-600"
      : "text-slate-400 group-hover:text-slate-600";
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={narrow ? label : undefined}
      title={narrow ? label : undefined}
      className={
        "group relative flex shrink-0 items-center rounded-xl py-2.5 text-sm transition-all " +
        (narrow ? "justify-center px-0 " : "gap-3 px-3 ") +
        cls
      }
    >
      {dark && active && <span aria-hidden className="absolute -left-3 top-2 bottom-2 w-1 rounded-r-full bg-brand-green" />}
      {icon && <span className={iconCls}>{icon}</span>}
      {!narrow && <span className="whitespace-nowrap">{label}</span>}
      <Pending narrow={narrow} />
    </Link>
  );
}

function Pending({ narrow }: { narrow: boolean }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <Spinner className={narrow ? "absolute right-1 top-1 h-3 w-3" : "ml-auto h-3 w-3"} />;
}
