"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { clampWidth, columnsToCookie, labelOf, moveColumn, readColumns, usualColumns, type ColumnSet, type ColumnSetting } from "@/lib/table-columns";

const savedColumns = (cookie: string) =>
  document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${cookie}=`))
    ?.slice(cookie.length + 1);

/**
 * The person's column set-up, remembered in a cookie so the page opens the
 * same way next time without a flicker. In the browser the cookie is read
 * directly, because a page kept from a moment ago may hold an older set-up.
 */
export function useColumns<K extends string>(set: ColumnSet<K>, initial: ColumnSetting<K>[]) {
  const [columns, setColumns] = useState(() => (typeof document === "undefined" ? initial : readColumns(set, savedColumns(set.cookie))));
  const save = (next: ColumnSetting<K>[]) => {
    setColumns(next);
    document.cookie = `${set.cookie}=${columnsToCookie(next)}; path=/; max-age=31536000; samesite=lax`;
  };
  /** While dragging: show the new width, save it when the drag ends. */
  const withWidth = (key: K, width: number) => columns.map((c) => (c.key === key ? { ...c, width: clampWidth(width) } : c));
  return { columns, save, preview: setColumns, withWidth };
}

/** A heading that sorts when clicked, with a right edge that can be dragged to change the width. */
export function ColumnHeader<K extends string>({
  set,
  column,
  sorted,
  href,
  onPreview,
  onSave,
  className,
}: {
  set: ColumnSet<K>;
  column: ColumnSetting<K>;
  sorted: "up" | "down" | null;
  href: string;
  onPreview: (width: number) => void;
  onSave: (width: number) => void;
  className?: string;
}) {
  const drag = useRef<{ x: number; width: number; now: number } | null>(null);
  const label = labelOf(set, column.key);
  const usual = set.columns.find((c) => c.key === column.key)!.width;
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

/** "Columns" button: tick which columns show, and drag or use the arrows to change their order. */
export function ColumnPicker<K extends string>({
  set,
  columns,
  onChange,
}: {
  set: ColumnSet<K>;
  columns: ColumnSetting<K>[];
  onChange: (next: ColumnSetting<K>[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [dragged, setDragged] = useState<K | null>(null);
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
              const fixed = c.key === set.columns[0].key;
              const label = labelOf(set, c.key);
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
            <button type="button" onClick={() => onChange(usualColumns(set))} className="hover:underline">
              Reset to usual
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
