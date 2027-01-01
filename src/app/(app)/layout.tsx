import Link from "next/link";
import { cookies } from "next/headers";
import { can, requireSession } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/roles";
import { todayIst } from "@/lib/compliance";
import { NavLink } from "./nav-link";
import { MobileNav } from "./mobile-nav";
import { UserMenu } from "./user-menu";
import { SidebarFrame, SidebarToggle } from "./sidebar";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";
import { BrandBadge, BrandLockup } from "@/components/ui/brand";
import { Avatar } from "@/components/ui/avatar";
import {
  IconBell,
  IconCalendar,
  IconCalendarDays,
  IconClients,
  IconCompliance,
  IconDashboard,
  IconSettings,
  IconTasks,
  IconSun,
  IconTag,
  IconTemplate,
  IconUsers,
} from "@/components/ui/icons";

/** "2026-12-09" -> "Wednesday, 9 December 2026" */
function longDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [session, cookieStore] = await Promise.all([requireSession(), cookies()]);
  const collapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === "closed";
  const { user, firmName, unread } = session;
  const isManager = can(session, "tasks_all");

  const groups = [
    {
      title: "Workspace",
      links: [
        { href: "/dashboard", label: "Dashboard", icon: <IconDashboard />, show: true },
        { href: "/clients", label: "Clients", icon: <IconClients />, show: true },
        { href: "/tasks", label: isManager ? "Tasks" : "My tasks", icon: <IconTasks />, show: true },
        { href: "/calendar", label: "Calendar", icon: <IconCalendarDays />, show: true },
      ],
    },
    {
      title: "Setup",
      links: [
        { href: "/compliances", label: "Compliances", icon: <IconCompliance />, show: can(session, "compliance_setup") || can(session, "compliance_mapping") },
        { href: "/due-dates", label: "Due dates", icon: <IconCalendar />, show: can(session, "compliance_setup") },
        { href: "/settings/holidays", label: "Holidays", icon: <IconSun />, show: can(session, "compliance_setup") },
        { href: "/settings/templates", label: "Templates", icon: <IconTemplate />, show: can(session, "templates_edit") },
        { href: "/settings/tags", label: "Client tags", icon: <IconTag />, show: can(session, "clients_edit") },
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
    <SidebarFrame initialCollapsed={collapsed}>
      {/* Left menu on desktop; the round button on its edge makes it narrow (icons only) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[13rem] flex-col bg-brand text-white/80 transition-[width] duration-200 group-data-[sidebar=closed]/sb:w-[4.5rem] lg:flex">
        <SidebarToggle />
        <Link
          href="/dashboard"
          title={brand}
          className="relative block overflow-hidden px-5 pb-6 pt-6 group-data-[sidebar=closed]/sb:px-4"
        >
          <span className="group-data-[sidebar=closed]/sb:hidden">
            <BrandLockup name={brand} />
          </span>
          <BrandBadge name={brand} className="hidden bg-white/10 ring-1 ring-white/20 group-data-[sidebar=closed]/sb:flex" />
        </Link>
        <nav className="relative flex flex-1 flex-col gap-7 overflow-y-auto overflow-x-hidden px-3 py-1">
          {groups.slice(0, 1).map((g) => (
            <div key={g.title} className="flex flex-col gap-1">
              <p className="px-3 pb-1 text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-white/60 group-data-[sidebar=closed]/sb:hidden">
                {g.title}
              </p>
              {g.links.map((l) => (
                <NavLink key={l.href} href={l.href} label={l.label} icon={l.icon} dark />
              ))}
            </div>
          ))}
        </nav>
        <UserMenu
          userName={user.name}
          roleLabel={ROLE_LABELS[user.role]}
          links={(groups[1]?.links ?? []).map(({ href, label }) => ({ href, label }))}
        />
      </aside>

      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/75 backdrop-blur-xl">
        <div className="flex h-14 items-center gap-3 px-4 lg:h-16 lg:px-8">
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 lg:hidden">
            <BrandBadge name={brand} className="h-8 w-8 gap-[2px] rounded-lg text-[0.62rem]" />
            <span className="truncate font-heading text-sm font-bold text-brand">{brand}</span>
          </Link>
          <p className="hidden text-sm text-slate-500 lg:block">{longDate(todayIst())}</p>
          <div className="ml-auto flex items-center gap-1.5 text-sm">
            <Link
              href="/notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              title={unread ? `${unread} new notice${unread === 1 ? "" : "s"}` : "Notices"}
              aria-label="Notices"
            >
              <IconBell />
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 min-w-[1.15rem] rounded-full bg-rose-500 px-1 py-0.5 text-center text-[0.62rem] font-bold leading-none text-white ring-2 ring-white">
                  {unreadText}
                </span>
              )}
            </Link>
            <span className="hidden items-center gap-2 rounded-full py-1 pl-1 pr-3 sm:flex lg:hidden">
              <Avatar name={user.name} size="sm" />
              <span className="font-medium">{user.name}</span>
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 group-data-[sidebar=closed]/sb:lg:max-w-[100rem] pb-28 pt-5 sm:pt-7 lg:px-10 lg:pb-12 lg:pt-8">{children}</main>

      {/* Bottom menu on phones and tablets */}
      <MobileNav
        main={groups[0]!.links.map(({ href, label }) => ({ href, label }))}
        more={(groups[1]?.links ?? []).map(({ href, label }) => ({ href, label }))}
        userName={user.name}
        roleLabel={ROLE_LABELS[user.role]}
      />
    </SidebarFrame>
  );
}
