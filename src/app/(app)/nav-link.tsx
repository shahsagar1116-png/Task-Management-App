"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Spinner } from "@/components/ui/submit-button";

/** Menu link: bold for the page you are on, with a small spinner while it opens. */
export function NavLink({ href, label }: { href: string; label: string }) {
  const path = usePathname();
  const active = path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      className={
        "inline-flex items-center gap-1 " +
        (active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground")
      }
    >
      {label}
      <Pending />
    </Link>
  );
}

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className="h-3 w-3" /> : null;
}
