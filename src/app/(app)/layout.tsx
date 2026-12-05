import Link from "next/link";
import { requireSession } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { NavLink } from "./nav-link";
import { unreadNoticeCount } from "@/lib/notifications";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ user, firmName }, unread] = await Promise.all([requireSession(), unreadNoticeCount()]);

  const links = [
    { href: "/dashboard", label: "Dashboard", show: true },
    { href: "/tasks", label: user.role === "staff" ? "My tasks" : "Tasks", show: true },
    { href: "/clients", label: "Clients", show: true },
    { href: "/compliances", label: "Compliances", show: user.role !== "staff" },
    { href: "/due-dates", label: "Due dates", show: user.role !== "staff" },
    { href: "/settings/templates", label: "Templates", show: user.role !== "staff" },
    // Hidden for others, and the page and database also refuse them.
    { href: "/settings/users", label: "Users", show: user.role === "partner" },
    { href: "/settings/firm", label: "Firm settings", show: user.role === "partner" },
  ];

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/dashboard" className="font-semibold">
            {firmName || "Task Management"}
          </Link>
          <nav className="flex gap-4 text-sm">
            {links
              .filter((l) => l.show)
              .map((l) => (
                <NavLink key={l.href} href={l.href} label={l.label} />
              ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <Link
              href="/notifications"
              className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
              title={unread ? `${unread} new notice${unread === 1 ? "" : "s"}` : "Notices"}
            >
              Notices
              {unread > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-medium leading-none text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <span>
              {user.name}{" "}
              <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                {ROLE_LABELS[user.role]}
              </span>
            </span>
            <form action="/auth/signout" method="post">
              <Button variant="outline" size="sm" type="submit">
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
