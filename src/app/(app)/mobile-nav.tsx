"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/submit-button";
import {
  IconCalendar,
  IconCalendarDays,
  IconClients,
  IconCompliance,
  IconGear,
  IconDashboard,
  IconSettings,
  IconTasks,
  IconSun,
  IconTag,
  IconTemplate,
  IconUsers,
} from "@/components/ui/icons";

type Item = { href: string; label: string };

const ICONS: Record<string, React.ReactNode> = {
  "/dashboard": <IconDashboard width={22} height={22} />,
  "/tasks": <IconTasks width={22} height={22} />,
  "/calendar": <IconCalendarDays width={22} height={22} />,
  "/clients": <IconClients width={22} height={22} />,
  "/compliances": <IconCompliance />,
  "/due-dates": <IconCalendar />,
  "/settings/templates": <IconTemplate />,
  "/settings/holidays": <IconSun />,
  "/settings/tags": <IconTag />,
  "/settings/users": <IconUsers />,
  "/settings/firm": <IconSettings />,
};

const isActive = (path: string, href: string) => path === href || path.startsWith(href + "/");

/** Tab bar fixed to the bottom of the screen on phones and tablets (hidden on desktop). */
export function MobileNav({
  main,
  more,
  userName,
  roleLabel,
}: {
  main: Item[];
  more: Item[];
  userName: string;
  roleLabel: string;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  // Close the "More" sheet whenever a new page opens.
  useEffect(() => setOpen(false), [path]);
  const moreActive = more.some((m) => isActive(path, m.href));

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)} aria-hidden />
      )}
      {open && (
        <div className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 rounded-2xl border bg-card p-2 shadow-xl lg:hidden">
          <div className="px-3 pb-2 pt-1 text-sm">
            <span className="font-medium">{userName}</span>{" "}
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">{roleLabel}</span>
          </div>
          {more.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className={
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm " +
                (isActive(path, m.href) ? "bg-indigo-50 font-semibold text-indigo-700" : "text-slate-700 active:bg-muted")
              }
            >
              <span className="text-slate-400">{ICONS[m.href]}</span>
              {m.label}
            </Link>
          ))}
          <form action="/auth/signout" method="post" className="mt-1 border-t pt-1">
            <button type="submit" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-red-600 active:bg-red-50">
              Sign out
            </button>
          </form>
        </div>
      )}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        aria-label="Menu"
      >
        <div className="mx-auto flex max-w-lg">
          {main.map((m) => (
            <Tab key={m.href} href={m.href} label={m.label} active={isActive(path, m.href)} icon={ICONS[m.href]} />
          ))}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className={
              "flex flex-1 flex-col items-center gap-0.5 py-2 text-[0.7rem] font-medium " +
              (open || moreActive ? "text-indigo-600" : "text-slate-500")
            }
          >
            {more.length > 0 ? (
              <IconGear width={22} height={22} />
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <circle cx="5" cy="12" r="1" />
                <circle cx="12" cy="12" r="1" />
                <circle cx="19" cy="12" r="1" />
              </svg>
            )}
            {more.length > 0 ? "Settings" : "More"}
          </button>
        </div>
      </nav>
    </>
  );
}

function Tab({ href, label, active, icon }: Item & { active: boolean; icon: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={
        "relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[0.7rem] font-medium " +
        (active ? "text-indigo-600" : "text-slate-500")
      }
    >
      {active && <span aria-hidden className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-indigo-600" />}
      {icon}
      <span className="flex items-center gap-1">
        {label}
        <Pending />
      </span>
    </Link>
  );
}

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className="h-2.5 w-2.5" /> : null;
}
