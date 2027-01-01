"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  TASK_COLUMNS,
  TASK_COLUMNS_COOKIE,
  clampWidth,
  columnLabel,
  columnsFromCookie,
  columnsToCookie,
  defaultColumns,
  moveColumn,
  type ColumnSetting,
  type TaskColumn,
} from "@/lib/task-columns";

const savedColumns = () =>
  document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${TASK_COLUMNS_COOKIE}=`))
    ?.slice(TASK_COLUMNS_COOKIE.length + 1);

/**
 * The person's column set-up, remembered in a cookie so the page opens the
 * same way next time without a flicker. In the browser the cookie is read
 * directly, because a page kept from a moment ago may hold an older set-up.
 */
export function useColumns(initial: ColumnSetting[]) {
  const [columns, setColumns] = useState(() => (typeof document === "undefined" ? initial : columnsFromCookie(savedColumns())));
  const save = (next: ColumnSetting[]) => {
    setColumns(next);
    document.cookie = `${TASK_COLUMNS_COOKIE}=${columnsToCookie(next)}; path=/; max-age=31536000; samesite=lax`;
  };
  /** While dragging: show the new width, save it when the drag ends. */
  const withWidth = (key: TaskColumn, width: number) =>
    columns.map((c) => (c.key === key ? { ...c, width: clampWidth(width) } : c));
  return { columns, save, preview: setColumns, withWidth };
}

/** A heading that sorts when clicked, with a right edge that can be dragged to change the width. */
export function ColumnHeader({
  column,
  sorted,
  href,
  onPreview,
  onSave,
  className,
}: {
  column: ColumnSetting;
  sorted: "up" | "down" | null;
  href: string;
  onPreview: (width: number) => void;
  onSave: (width: number) => void;
  className?: string;
}) {
  const drag = useRef<{ x: number; width: number; now: number } | null>(null);
  const label = columnLabel(column.key);
  const usual = TASK_COLUMNS.find((c) => c.key === column.key)!.width;
  return (
    <th
      scope="col"
      aria-sort={sorted === "up" ? "ascending" : sorted === "down" ? "descending" : "none"}
      className={cn("sticky top-0 z-10 border-b bg-slate-50 p-0 font-medium", className)}
    >
      <Link
        href={href}
        scroll={false}
        title={`${label}: click to sort`}
        className={cn("flex items-center gap-1 px-3 py-3 hover:text-slate-900", sorted && "text-indigo-700")}
      >
        <span className="truncate">{label}</span>
        <span aria-hidden className={sorted ? "" : "opacity-40"}>
          {sorted === "up" ? "↑" : sorted === "down" ? "↓" : "↕"}
        </span>
      </Link>
      <span
        role="separator"
        aria-orientation="vertical"
        aria-label={`Width of ${label}`}
        aria-valuenow={column.width}
        tabIndex={0}
        title="Drag to change the width. Double-click for the usual width."
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, width: column.width, now: column.width };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          drag.current.now = clampWidth(drag.current.width + e.clientX - drag.current.x);
          onPreview(drag.current.now);
        }}
        onLostPointerCapture={() => {
          const d = drag.current;
          drag.current = null;
          if (d && d.now !== d.width) onSave(d.now);
        }}
        onDoubleClick={() => onSave(usual)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          onSave(column.width + (e.key === "ArrowRight" ? 10 : -10));
        }}
        className="group/edge absolute inset-y-0 right-0 flex w-3 cursor-col-resize touch-none items-center justify-end focus-visible:outline-none"
      >
        <span className="h-4 w-0.5 rounded bg-slate-300 transition-all group-hover/edge:h-full group-hover/edge:bg-indigo-500 group-focus-visible/edge:h-full group-focus-visible/edge:bg-indigo-500 group-active/edge:h-full group-active/edge:bg-indigo-500" />
      </span>
    </th>
  );
}

/**
 * Holds the table and scrolls it inside its own box. The sideways scroll bar is
 * a separate one that stays at the bottom of the screen for as long as the
 * table is in view, so nobody has to go to the end of the list to find it.
 */
export function TableScroll({ children }: { children: React.ReactNode }) {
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
    <div className="isolate">
      <div
        ref={box}
        onScroll={() => follow(box.current, bar.current)}
        className="table-box max-h-[max(24rem,calc(100dvh-11.5rem))] overflow-auto rounded-2xl border border-slate-200/70 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_30px_-18px_rgba(15,23,42,0.18)]"
      >
        {children}
      </div>
      <div
        ref={bar}
        aria-hidden
        onScroll={() => follow(bar.current, box.current)}
        style={{ marginRight: size.gutter }}
        className="table-bar sticky bottom-0 z-20 overflow-x-auto overflow-y-hidden"
      >
        <div className="h-px" style={{ width: size.content }} />
      </div>
    </div>
  );
}

/** "Columns" button: tick which columns show, and drag or use the arrows to change their order. */
export function ColumnPicker({ columns, onChange }: { columns: ColumnSetting[]; onChange: (next: ColumnSetting[]) => void }) {
  const [open, setOpen] = useState(false);
  const [dragged, setDragged] = useState<TaskColumn | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const shown = columns.filter((c) => c.shown).length;

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const arrow = "flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-25";
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(
          "inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-sm font-medium shadow-sm transition",
          open ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-input bg-background hover:border-primary/40 hover:text-primary",
        )}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
          <path d="M4 5h16v14H4zM9.5 5v14M14.5 5v14" />
        </svg>
        Columns
        <span className="text-xs font-normal text-muted-foreground">
          {shown} of {columns.length}
        </span>
      </button>
      {open && (
        <div role="group" aria-label="Choose columns" className="absolute right-0 top-full z-30 mt-1.5 w-72 rounded-xl border bg-card shadow-xl">
          <p className="border-b px-3 py-2 text-xs text-muted-foreground">Tick to show. Drag a row, or use its arrows, to change the order.</p>
          <ul className="max-h-[min(26rem,55vh)] overflow-y-auto p-1.5">
            {columns.map((c, i) => {
              const fixed = c.key === "task";
              const label = columnLabel(c.key);
              return (
                <li
                  key={c.key}
                  draggable={!fixed}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", label);
                    setDragged(c.key);
                  }}
                  onDragOver={(e) => {
                    if (!dragged) return;
                    e.preventDefault();
                    if (dragged !== c.key) onChange(moveColumn(columns, dragged, i));
                  }}
                  onDrop={(e) => e.preventDefault()}
                  onDragEnd={() => setDragged(null)}
                  className={cn("flex items-center gap-1 rounded-lg px-1.5 text-sm hover:bg-slate-50", !fixed && "cursor-grab", dragged === c.key && "bg-indigo-50")}
                >
                  <span aria-hidden className={cn("text-slate-300", fixed && "invisible")}>
                    ⠿
                  </span>
                  <label className="flex min-w-0 flex-1 items-center gap-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={c.shown}
                      disabled={fixed}
                      onChange={() => onChange(columns.map((x) => (x.key === c.key ? { ...x, shown: !x.shown } : x)))}
                    />
                    {label}
                    {fixed && <span className="text-xs text-muted-foreground">always shown</span>}
                  </label>
                  {!fixed && (
                    <>
                      <button type="button" aria-label={`Move ${label} earlier`} title="Move earlier" disabled={i <= 1} onClick={() => onChange(moveColumn(columns, c.key, i - 1))} className={arrow}>
                        ↑
                      </button>
                      <button type="button" aria-label={`Move ${label} later`} title="Move later" disabled={i === columns.length - 1} onClick={() => onChange(moveColumn(columns, c.key, i + 1))} className={arrow}>
                        ↓
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex justify-between border-t px-3 py-2 text-sm font-medium text-indigo-700">
            <button type="button" onClick={() => onChange(columns.map((c) => ({ ...c, shown: true })))} className="hover:underline">
              Show all
            </button>
            <button type="button" onClick={() => onChange(defaultColumns())} className="hover:underline">
              Reset to usual
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
