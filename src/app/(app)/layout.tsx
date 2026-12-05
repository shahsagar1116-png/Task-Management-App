import Link from "next/link";
import { requireSession } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/roles";
import { NavLink } from "./nav-link";
import { MobileNav } from "./mobile-nav";
import { unreadNoticeCount } from "@/lib/notifications";
import {
  IconBell,
  IconCalendar,
  IconClients,
  IconCompliance,
  IconDashboard,
  IconSettings,
  IconTasks,
  IconTemplate,
  IconUsers,
} from "@/components/ui/icons";

/** "Sagar B Shah & Associates" -> "SBS" for the little badge next to the name. */
function initials(text: string, max = 3) {
  return (
    text
      .split(/\s+/)
      .filter((w) => /^[A-Za-z]/.test(w))
      .map((w) => w[0]!.toUpperCase())
      .slice(0, max)
      .join("") || "TM"
  );
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ user, firmName }, unread] = await Promise.all([requireSession(), unreadNoticeCount()]);
  const isManager = user.role !== "staff";

  const groups = [
    {
      title: "Work",
      links: [
        { href: "/dashboard", label: "Dashboard", icon: <IconDashboard />, show: true },
        { href: "/tasks", label: isManager ? "Tasks" : "My tasks", icon: <IconTasks />, show: true },
        { href: "/clients", label: "Clients", icon: <IconClients />, show: true },
      ],
    },
    {
      title: "Setup",
      links: [
        { href: "/compliances", label: "Compliances", icon: <IconCompliance />, show: isManager },
        { href: "/due-dates", label: "Due dates", icon: <IconCalendar />, show: isManager },
        { href: "/settings/templates", label: "Templates", icon: <IconTemplate />, show: isManager },
        // Hidden for others, and the page and database also refuse them.
        { href: "/settings/users", label: "Users", icon: <IconUsers />, show: user.role === "partner" },
        { href: "/settings/firm", label: "Firm settings", icon: <IconSettings />, show: user.role === "partner" },
      ],
    },
  ]
    .map((g) => ({ ...g, links: g.links.filter((l) => l.show) }))
    .filter((g) => g.links.length > 0);

  const brand = firmName || "Task Management";
  const unreadText = unread > 99 ? "99+" : String(unread);

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Left menu on desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r bg-card lg:flex">
        <Link href="/dashboard" className="flex items-center gap-3 px-5 py-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-bold tracking-wide text-white shadow-sm">
            {initials(brand)}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block text-sm font-semibold">{brand}</span>
            <span className="block text-xs text-muted-foreground">Compliance tracker</span>
          </span>
        </Link>
        <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-2">
          {groups.map((g) => (
            <div key={g.title} className="flex flex-col gap-0.5">
              <p className="px-3 pb-1 text-[0.68rem] font-semibold uppercase tracking-wider text-slate-400">{g.title}</p>
              {g.links.map((l) => (
                <NavLink key={l.href} href={l.href} label={l.label} icon={l.icon} />
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t p-3">
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-100">
              {initials(user.name, 2)}
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block text-xs text-muted-foreground">{ROLE_LABELS[user.role]}</span>
            </span>
          </div>
        </div>
      </aside>

      {/* Top bar: notices and sign out; on small screens also the menu */}
      <header className="sticky top-0 z-20 border-b bg-card/85 backdrop-blur supports-[backdrop-filter]:bg-card/70">
        <div className="flex items-center gap-3 px-4 py-2.5 lg:px-8">
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2 lg:hidden">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-[0.65rem] font-bold text-white">
              {initials(brand)}
            </span>
            <span className="truncate text-sm font-semibold">{brand}</span>
          </Link>
          <div className="ml-auto flex items-center gap-2 text-sm">
            <Link
              href="/notifications"
              className="relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title={unread ? `${unread} new notice${unread === 1 ? "" : "s"}` : "Notices"}
            >
              <IconBell />
              <span className="hidden sm:inline">Notices</span>
              {unread > 0 && (
                <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[0.7rem] font-semibold leading-none text-white">
                  {unreadText}
                </span>
              )}
            </Link>
            <span className="hidden items-center gap-2 sm:flex lg:hidden">
              <span className="font-medium">{user.name}</span>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                {ROLE_LABELS[user.role]}
              </span>
            </span>
            <form action="/auth/signout" method="post" className="hidden sm:block">
              <button
                type="submit"
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-input bg-background px-3 text-sm font-medium shadow-sm transition-colors hover:bg-muted"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-5 pb-28 sm:pt-6 lg:px-8 lg:py-8">{children}</main>

      {/* Bottom menu on phones and tablets */}
      <MobileNav
        main={groups[0]!.links.map(({ href, label }) => ({ href, label }))}
        more={(groups[1]?.links ?? []).map(({ href, label }) => ({ href, label }))}
        userName={user.name}
        roleLabel={ROLE_LABELS[user.role]}
      />
    </div>
  );
}
