"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Holds a table that can be wider than the screen; use it for every table. `tall`
 * is for long lists: the table also scrolls up and down inside its own box, with
 * its headings staying in view. The sideways scroll bar is
 * a separate one that stays at the bottom of the screen for as long as the
 * table is in view, so nobody has to go to the end of the list to find it. It
 * is not there when every column fits, nor on touch screens, which swipe.
 */
export function TableScroll({ tall, className, children }: { tall?: boolean; className?: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ content: 0, gutter: 0 });

  useEffect(() => {
    const el = box.current!;
    const measure = () => {
      const next = { content: el.scrollWidth, gutter: el.offsetWidth - el.clientWidth };
      setSize((s) => (s.content === next.content && s.gutter === next.gutter ? s : next));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, []);

  const follow = (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
    if (from && to && Math.abs(from.scrollLeft - to.scrollLeft) >= 1) to.scrollLeft = from.scrollLeft;
  };
  return (
    <div className="isolate min-w-0">
      <div
        ref={box}
        onScroll={() => follow(box.current, bar.current)}
        className={cn("table-box overflow-auto", tall && "table-tall max-h-[max(24rem,calc(100dvh-11.5rem))]", className)}
      >
        {children}
      </div>
      <div
        ref={bar}
        aria-hidden
        onScroll={() => follow(bar.current, box.current)}
        style={{ marginRight: size.gutter }}
        className="table-bar sticky z-20 overflow-x-auto overflow-y-hidden"
      >
        <div className="h-px" style={{ width: size.content }} />
      </div>
    </div>
  );
}
