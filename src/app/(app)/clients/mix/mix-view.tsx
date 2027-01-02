"use client";

import { Fragment, useRef, useState } from "react";
import Link from "next/link";
import { CLIENT_TYPE_LABELS } from "@/lib/clients";
import { share, type ClientMix, type MixRow, type MixType } from "@/lib/client-mix";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TableScroll } from "@/components/ui/table-scroll";
import { cn } from "@/lib/utils";

const typeLabel = (t: MixType) => (t === "none" ? "Type not set" : CLIENT_TYPE_LABELS[t]);

type Show = (title: string, ids: string[]) => void;

export function MixView({ mix }: { mix: ClientMix }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState<{ title: string; ids: string[] }>({ title: "", ids: [] });
  const show: Show = (title, ids) => {
    setList({ title, ids });
    dialog.current?.showModal();
  };
  const byId = new Map(mix.clients.map((c) => [c.id, c]));
  const total = mix.clients.length;

  if (!total) return <p className="rounded-xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">No active clients yet.</p>;

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>By type</CardTitle>
            <CardDescription>{total} active clients</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars total={total} show={show} rows={mix.types.map((t) => ({ label: typeLabel(t.type), ids: t.clients }))} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>By kind of work</CardTitle>
            <CardDescription>A client you do several kinds of work for is counted in each</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars
              total={total}
              show={show}
              rows={[
                ...mix.categories.map((c) => ({ label: c.category as string, ids: c.all })),
                ...(mix.unmapped.all.length ? [{ label: "No compliance yet", ids: mix.unmapped.all, quiet: true }] : []),
              ]}
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Type and compliance together</CardTitle>
          <CardDescription>How many clients of each type you do each compliance for</CardDescription>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          <TableScroll tall className="rounded-b-2xl">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="left-0 min-w-44 px-4 py-2 sm:sticky">Compliance</th>
                  <th className="px-3 py-2 text-right">All</th>
                  {mix.types.map((t) => (
                    <th key={t.type} className="whitespace-nowrap px-3 py-2 text-right">
                      {typeLabel(t.type)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {mix.categories.map((c) => (
                  <Fragment key={c.category}>
                    <Row mix={mix} row={c} label={`${c.category} (any)`} show={show} strong />
                    {c.compliances.map((r) => (
                      <Row key={r.id} mix={mix} row={r} label={r.name} show={show} />
                    ))}
                  </Fragment>
                ))}
                {mix.unmapped.all.length > 0 && <Row mix={mix} row={mix.unmapped} label="No compliance yet" show={show} strong />}
                <Row
                  mix={mix}
                  row={{ all: mix.clients.map((c) => c.id), byType: Object.fromEntries(mix.types.map((t) => [t.type, t.clients])) }}
                  label="All active clients"
                  show={show}
                  strong
                />
              </tbody>
            </table>
          </TableScroll>
        </CardContent>
      </Card>

      {mix.unused.length > 0 && (
        <p className="text-sm text-muted-foreground">Not set for any client: {mix.unused.map((t) => t.name).join(", ")}.</p>
      )}

      <dialog
        ref={dialog}
        aria-labelledby="mix-list-title"
        // A click on the dark area around the box closes it.
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border bg-card p-0 shadow-xl backdrop:bg-slate-900/40"
      >
        <div className="flex max-h-[80dvh] flex-col">
          <div className="flex items-start gap-3 border-b px-5 py-4">
            <div className="min-w-0">
              <h2 id="mix-list-title" className="text-base font-semibold">
                {list.title}
              </h2>
              <p className="text-sm text-muted-foreground">{list.ids.length === 1 ? "1 client" : `${list.ids.length} clients`}</p>
            </div>
            <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => dialog.current?.close()}>
              Close
            </Button>
          </div>
          <ul className="divide-y overflow-y-auto">
            {list.ids.map((id) => {
              const c = byId.get(id)!;
              return (
                <li key={id}>
                  <Link href={`/clients/${id}`} className="flex items-baseline gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
                    <span className="font-medium text-primary">{c.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                      {typeLabel(c.type ?? "none")}
                      {c.code && ` · ${c.code}`}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </dialog>
    </>
  );
}

/** One bar per row; the full width stands for all active clients. */
function Bars({ rows, total, show }: { rows: { label: string; ids: string[]; quiet?: boolean }[]; total: number; show: Show }) {
  return (
    <ul className="-mx-2 flex flex-col">
      {rows.map((r) => (
        <li key={r.label}>
          <button
            type="button"
            onClick={() => show(r.label, r.ids)}
            className="grid w-full cursor-pointer grid-cols-[8.5rem_1fr_5rem] items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50"
          >
            <span>{r.label}</span>
            <span aria-hidden className="h-3 rounded-r bg-slate-100">
              <span
                className={cn("block h-full min-w-1 rounded-r", r.quiet ? "bg-slate-400" : "bg-indigo-600")}
                style={{ width: `${(r.ids.length / total) * 100}%` }}
              />
            </span>
            <span className="text-right tabular-nums">
              <span className="font-semibold">{r.ids.length}</span>{" "}
              <span className="inline-block w-9 text-xs text-muted-foreground">{share(r.ids.length, total)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Row({ mix, row, label, show, strong }: { mix: ClientMix; row: MixRow; label: string; show: Show; strong?: boolean }) {
  const cell = (ids: string[] | undefined, title: string) =>
    ids?.length ? (
      <button
        type="button"
        onClick={() => show(title, ids)}
        aria-label={`${title}: ${ids.length}`}
        className="-my-1 min-w-8 cursor-pointer rounded px-2 py-1 text-right tabular-nums text-primary hover:bg-indigo-100"
      >
        {ids.length}
      </button>
    ) : (
      <span className="px-2 text-slate-300">–</span>
    );
  return (
    <tr className={cn(strong && "bg-slate-50 font-semibold")}>
      <td className={cn("left-0 px-4 py-2 sm:sticky", strong ? "bg-slate-50" : "bg-card pl-8")}>{label}</td>
      <td className="px-1 py-2 text-right font-semibold">{cell(row.all, label)}</td>
      {mix.types.map((t) => (
        <td key={t.type} className="px-1 py-2 text-right">
          {cell(row.byType[t.type], `${label} · ${typeLabel(t.type)}`)}
        </td>
      ))}
    </tr>
  );
}
