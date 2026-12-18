"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { IconChevronLeft } from "@/components/ui/icons";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";

const SidebarContext = createContext<{ collapsed: boolean; toggle: () => void }>({
  collapsed: false,
  toggle: () => {},
});

export const useSidebar = () => useContext(SidebarContext);

/**
 * Wraps every page. Holds whether the desktop side menu is narrow (icons only)
 * and moves the page over to match. Phones use the bottom menu and are not affected.
 */
export function SidebarFrame({
  initialCollapsed,
  children,
}: {
  initialCollapsed: boolean;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);

  const toggle = useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      document.cookie = `${SIDEBAR_COOKIE}=${next ? "closed" : "open"}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }, []);

  // Ctrl+B (Cmd+B on Mac) also opens and closes the menu, unless you are typing.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "b" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      toggle();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [toggle]);

  return (
    <SidebarContext.Provider value={{ collapsed, toggle }}>
      <div
        data-sidebar={collapsed ? "closed" : "open"}
        className={
          "group/sb min-h-screen transition-[padding] duration-200 " + (collapsed ? "lg:pl-[4.5rem]" : "lg:pl-[17rem]")
        }
      >
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

/** Round button on the edge of the side menu that makes it narrow or wide again. */
export function SidebarToggle() {
  const { collapsed, toggle } = useSidebar();
  const label = collapsed ? "Show menu" : "Hide menu";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      aria-expanded={!collapsed}
      title={`${label} (Ctrl+B)`}
      className="absolute -right-3 top-[2.1rem] z-10 flex h-6 w-6 items-center justify-center rounded-full bg-white text-slate-600 shadow-md shadow-black/30 ring-1 ring-slate-300 transition-colors hover:bg-indigo-50 hover:text-indigo-700"
    >
      <IconChevronLeft
        width={14}
        height={14}
        strokeWidth={2.4}
        className={"transition-transform duration-200 " + (collapsed ? "rotate-180" : "")}
      />
    </button>
  );
}
