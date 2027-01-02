"use client";

import Link from "next/link";
import { Avatar, Person } from "@/components/ui/avatar";
import { ColumnHeader, ColumnPicker, useColumns } from "@/components/ui/columns";
import { TableScroll } from "@/components/ui/table-scroll";
import { Tags } from "@/components/ui/tag";
import { CLIENT_COLUMN_SET, type ClientColumn } from "@/lib/client-columns";
import { formatDate } from "@/lib/format";
import { GST_SCHEME_LABELS, type GstScheme } from "@/lib/gst";
import type { ColumnSetting } from "@/lib/table-columns";
import { cn } from "@/lib/utils";

export type ClientRow = {
  id: string;
  name: string;
  code: string;
  type: string;
  tags: string[];
  pan: string;
  gstins: { gstin: string; scheme: GstScheme | null }[];
  mobile: string;
  staff: string;
  reviewer: string;
  contact: string;
  whatsapp: string;
  email: string;
  tan: string;
  cin: string;
  remarks: string;
  status: "Active" | "Inactive" | "Archived";
  created: string;
};

const dash = <span className="text-muted-foreground">—</span>;
const mono = (text: string) => (text ? <span className="font-mono text-xs">{text}</span> : dash);

/** What a client shows in one column of the table. */
function Cell({ column, r, tagHrefs }: { column: ClientColumn; r: ClientRow; tagHrefs: Record<string, string> }) {
  switch (column) {
    case "name":
      return (
        <span className="flex items-center gap-2.5">
          <Avatar name={r.name} size="md" square className="rounded-lg" />
          <span className="min-w-0">
            <Link href={`/clients/${r.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
              {r.name}
            </Link>
            {r.status !== "Active" && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs">{r.status}</span>}
          </span>
        </span>
      );
    case "gstin":
      return r.gstins.length ? r.gstins.map((g) => <div key={g.gstin}>{mono(g.gstin)}</div>) : dash;
    case "filing":
      // One line per GSTIN, in step with the GSTIN column.
      return r.gstins.length ? r.gstins.map((g) => <div key={g.gstin}>{g.scheme ? GST_SCHEME_LABELS[g.scheme] : dash}</div>) : dash;
    case "tags":
      return r.tags.length ? <Tags tags={r.tags} hrefFor={(t) => tagHrefs[t]} /> : dash;
    case "pan":
    case "tan":
    case "cin":
      return mono(r[column]);
    case "staff":
    case "reviewer":
      return r[column] ? <Person name={r[column]} /> : dash;
    case "email":
      return r.email ? <span title={r.email}>{r.email}</span> : dash;
    case "remarks":
      return r.remarks ? (
        <span className="line-clamp-2" title={r.remarks}>
          {r.remarks}
        </span>
      ) : (
        dash
      );
    case "created":
      return formatDate(r.created);
    default:
      return r[column] || dash;
  }
}

/** Columns whose text may run over two lines; the rest stay on one. */
const WRAP: ClientColumn[] = ["name", "tags", "contact", "remarks"];

/**
 * The client table on wider screens, with the same adjustable columns as the
 * task list. The tick boxes belong to BulkTagForm around it, which reads them
 * from the page; a ticked row colours itself.
 */
export function ClientTable({
  rows,
  sorted,
  sortHrefs,
  tagHrefs,
  initialColumns,
  canTick,
  emptyText,
}: {
  rows: ClientRow[];
  sorted: { column: ClientColumn; descending: boolean };
  /** Address of the list sorted by each column. */
  sortHrefs: Record<ClientColumn, string>;
  /** Address of the list filtered by each tag on the page. */
  tagHrefs: Record<string, string>;
  initialColumns: ColumnSetting<ClientColumn>[];
  canTick: boolean;
  emptyText: string;
}) {
  const { columns, save, preview, withWidth } = useColumns(CLIENT_COLUMN_SET, initialColumns);
  const shown = columns.filter((c) => c.shown);
  const tickWidth = canTick ? 40 : 0;
  const nameAt = canTick ? "left-10" : "left-0";
  const bg = "bg-card group-hover:bg-slate-50 group-has-[input:checked]:bg-indigo-50";

  return (
    <div className="hidden flex-col gap-2 sm:flex">
      <div className="flex items-center justify-between gap-3 px-1">
        <p className="text-xs text-muted-foreground">Click a heading to sort. Drag the line at its right edge to change the width.</p>
        <ColumnPicker set={CLIENT_COLUMN_SET} columns={columns} onChange={save} />
      </div>
      <TableScroll tall className="rounded-2xl border border-slate-200/70 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_30px_-18px_rgba(15,23,42,0.18)]">
        <table
          className="w-full table-fixed border-separate border-spacing-0 text-left text-sm"
          style={{ minWidth: tickWidth + shown.reduce((sum, c) => sum + c.width, 0) }}
        >
          <colgroup>
            {canTick && <col style={{ width: tickWidth }} />}
            {shown.map((c) => (
              <col key={c.key} style={{ width: c.width }} />
            ))}
            {/* Takes up the space left over, so each column keeps the width it was given. */}
            <col />
          </colgroup>
          <thead>
            <tr>
              {canTick && (
                <th className="sticky left-0 top-0 z-20 border-b bg-slate-50 px-3 py-2">
                  <input type="checkbox" data-all aria-label="Tick all clients on this page" />
                </th>
              )}
              {shown.map((c) => (
                <ColumnHeader
                  key={c.key}
                  set={CLIENT_COLUMN_SET}
                  column={c}
                  sorted={sorted.column === c.key ? (sorted.descending ? "down" : "up") : null}
                  href={sortHrefs[c.key]}
                  onPreview={(w) => preview(withWidth(c.key, w))}
                  onSave={(w) => save(withWidth(c.key, w))}
                  className={c.key === "name" ? cn(nameAt, "z-20") : undefined}
                />
              ))}
              <th aria-hidden className="sticky top-0 z-10 border-b bg-slate-50 p-0" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cn("group", r.status !== "Active" && "text-muted-foreground")}>
                {canTick && (
                  <td className={cn("sticky left-0 z-[5] border-b border-slate-100 px-3 py-2.5", bg)}>
                    {r.status !== "Archived" && <input type="checkbox" name="client" value={r.id} aria-label={`Tick ${r.name}`} />}
                  </td>
                )}
                {shown.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "overflow-hidden border-b border-slate-100 px-3 py-2",
                      WRAP.includes(c.key) ? "break-words" : "text-ellipsis whitespace-nowrap",
                      c.key === "name" && cn("sticky z-[5] border-r", nameAt),
                      bg,
                    )}
                  >
                    <Cell column={c.key} r={r} tagHrefs={tagHrefs} />
                  </td>
                ))}
                <td className={cn("border-b border-slate-100 p-0", bg)} />
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="sticky left-0 px-4 py-8 text-center text-sm text-muted-foreground">{emptyText}</p>}
      </TableScroll>
    </div>
  );
}
