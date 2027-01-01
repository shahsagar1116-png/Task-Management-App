"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import {
  IconCalendar,
  IconCompliance,
  IconGear,
  IconLogout,
  IconSettings,
  IconSun,
  IconTag,
  IconTemplate,
  IconUsers,
} from "@/components/ui/icons";
import { useSidebar } from "./sidebar";

const ICONS: Record<string, React.ReactNode> = {
  "/compliances": <IconCompliance />,
  "/due-dates": <IconCalendar />,
  "/settings/templates": <IconTemplate />,
  "/settings/holidays": <IconSun />,
  "/settings/tags": <IconTag />,
  "/settings/users": <IconUsers />,
  "/settings/firm": <IconSettings />,
};

const isActive = (path: string, href: string) => path === href || path.startsWith(href + "/");

/**
 * Name card at the bottom of the desktop side menu. Clicking it opens the
 * Settings menu (setup pages the person may open) and Sign out.
 */
export function UserMenu({
  userName,
  roleLabel,
  links,
}: {
  userName: string;
  roleLabel: string;
  links: { href: string; label: string }[];
}) {
  const path = usePathname();
  const narrow = useSidebar().collapsed;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const onSettingsPage = links.some((l) => isActive(path, l.href));

  // Close when a page opens, or on a click outside / Escape.
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", click);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", click);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={box} className="relative m-3">
      {open && (
        <div
          className={
            "absolute bottom-full z-40 mb-2 overflow-hidden rounded-2xl " +
            (narrow ? "left-0 w-60 " : "inset-x-0 ") +
            "bg-brand-dark p-1.5 shadow-2xl shadow-black/40 ring-1 ring-white/10"
          }
        >
          {links.length > 0 && (
            <>
              <p className="px-3 pb-1 pt-2 text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-white/60">
                Settings
              </p>
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className={
                    "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors " +
                    (isActive(path, l.href)
                      ? "bg-white/[0.13] font-semibold text-white"
                      : "text-white/80 hover:bg-white/[0.07] hover:text-white")
                  }
                >
                  <span className={isActive(path, l.href) ? "text-brand-green" : "text-white/60"}>{ICONS[l.href]}</span>
                  {l.label}
                </Link>
              ))}
              <div className="my-1.5 h-px bg-white/15" />
            </>
          )}
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-rose-300 transition-colors hover:bg-rose-500/10 hover:text-rose-200"
            >
              <IconLogout />
              Sign out
            </button>
          </form>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={narrow ? `${userName}, ${roleLabel}${links.length > 0 ? ", settings" : ""}` : undefined}
        title={narrow ? `${userName} · ${roleLabel}` : undefined}
        className={
          "flex w-full items-center rounded-2xl text-left ring-1 transition-colors " +
          (narrow ? "justify-center p-1.5 " : "gap-2.5 p-2.5 ") +
          (open || onSettingsPage
            ? "bg-white/[0.08] ring-indigo-400/30"
            : "bg-white/[0.04] ring-white/10 hover:bg-white/[0.07]")
        }
      >
        <Avatar name={userName} size="lg" className="ring-white/10" />
        {!narrow && (
          <>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-medium text-white">{userName}</span>
              <span className="block truncate text-xs text-white/65">{roleLabel}</span>
            </span>
            <span className="text-white/65" title={links.length > 0 ? "Settings" : "Sign out"}>
              {links.length > 0 ? <IconGear /> : <IconLogout />}
            </span>
          </>
        )}
      </button>
    </div>
  );
}
