"use client";

import { TableScroll } from "@/components/ui/table-scroll";
import { useActionState, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { bulkMap, type BulkFormState } from "../actions";
import { SortHeader } from "@/components/ui/sort-header";
import { Tags } from "@/components/ui/tag";
import { CLIENT_SORT_LABELS, NO_TAG, parseClientSort, sortClients, type ClientSort } from "@/lib/clients";

export type BulkClient = {
  id: string;
  name: string;
  code: string | null;
  tags: string[];
  defaultStaff: string;
  mapping: { active: boolean; staff: string; reviewer: string; start: string; end: string } | null;
};

export function BulkForm({
  typeId,
  typeName,
  clients,
  staff,
  reviewers,
  periods,
  defaultStart,
}: {
  typeId: string;
  typeName: string;
  clients: BulkClient[];
  staff: { id: string; name: string }[];
  reviewers: { id: string; name: string }[];
  periods: string[];
  defaultStart: string;
}) {
  const [state, action, pending] = useActionState<BulkFormState, FormData>(bulkMap, {});
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // Tag and order work on the list already loaded, so ticks are never lost.
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState<ClientSort>("name");
  const tagChoices = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of clients) for (const t of c.tags) n.set(t, (n.get(t) ?? 0) + 1);
    if (tag && tag !== NO_TAG && !n.has(tag)) n.set(tag, 0);
    return [...n].sort((a, b) => a[0].localeCompare(b[0], "en", { sensitivity: "base" }));
  }, [clients, tag]);
  const shown = useMemo(
    () => sortClients(clients.filter((c) => !tag || (tag === NO_TAG ? c.tags.length === 0 : c.tags.includes(tag))), sort),
    [clients, tag, sort],
  );
  // Ticked clients the tag filter hides still count, and are sent with the form.
  const shownIds = new Set(shown.map((c) => c.id));
  const pickedHidden = clients.filter((c) => picked.has(c.id) && !shownIds.has(c.id));
  const pickedShown = shown.filter((c) => picked.has(c.id)).length;
  const pickedCount = pickedShown + pickedHidden.length;
  const allPicked = shown.length > 0 && pickedShown === shown.length;
  const toggleAll = () =>
    setPicked((p) => {
      const n = new Set(p);
      for (const c of shown) {
        if (allPicked) n.delete(c.id);
        else n.add(c.id);
      }
      return n;
    });
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="type" value={typeId} />
      {state.errors && <Alert tone="error">{state.errors.join(" ")}</Alert>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="assign">Who does this work</Label>
          <Select id="assign" name="assign" defaultValue="default">
            <option value="default">Each client&apos;s assigned staff</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reviewer">Who reviews it</Label>
          <Select id="reviewer" name="reviewer" defaultValue="keep">
            <option value="keep">Leave as it is</option>
            <option value="client">Each client&apos;s reviewer</option>
            {reviewers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="start">Start from period</Label>
          <Select id="start" name="start" defaultValue={defaultStart}>
            {periods.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="end">Stop after period (optional)</Label>
          <Select id="end" name="end" defaultValue="">
            <option value="">— no end —</option>
            {periods.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </div>
      </div>

      {pickedHidden.map((c) => (
        <input key={c.id} type="hidden" name="client" value={c.id} />
      ))}

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-full flex-col gap-1.5 sm:w-56">
          <Label htmlFor="show-tag">Show clients tagged</Label>
          <Select id="show-tag" value={tag} onChange={(e) => setTag(e.target.value)}>
            <option value="">All clients ({clients.length})</option>
            <option value={NO_TAG}>No tag ({clients.filter((c) => c.tags.length === 0).length})</option>
            {tagChoices.map(([t, n]) => (
              <option key={t} value={t}>
                {t} ({n})
              </option>
            ))}
          </Select>
        </div>
        <div className="flex w-full flex-col gap-1.5 sm:w-56">
          <Label htmlFor="sort-by">Sort by</Label>
          <Select id="sort-by" value={sort} onChange={(e) => setSort(parseClientSort(e.target.value))}>
            {Object.entries(CLIENT_SORT_LABELS).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <span className="text-sm text-muted-foreground sm:pb-2">
          {shown.length === clients.length ? `${clients.length} client(s) listed` : `${shown.length} of ${clients.length} clients listed`}
        </span>
      </div>

      <TableScroll tall className="rounded-lg border">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="border-b bg-muted/50 text-muted-foreground">
            <tr>
              <th className="w-10 px-3 py-2">
                <input
                  type="checkbox"
                  aria-label="Tick all clients listed"
                  checked={allPicked}
                  onChange={toggleAll}
                />
              </th>
              <SortHeader column="code" label="Code" sort={sort} onSort={setSort} className="px-3 py-2 font-medium" />
              <SortHeader column="name" label="Client" sort={sort} onSort={setSort} className="px-3 py-2 font-medium" />
              <th className="px-3 py-2 font-medium">Assigned staff</th>
              <th className="px-3 py-2 font-medium">Already mapped?</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {shown.map((c) => (
              <tr key={c.id} className="hover:bg-muted/40" onClick={() => toggle(c.id)}>
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    name="client"
                    value={c.id}
                    checked={picked.has(c.id)}
                    onChange={() => toggle(c.id)}
                    onClick={(e) => e.stopPropagation()}
                  />
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{c.code}</td>
                <td className="px-3 py-2">
                  {c.name}
                  <Tags tags={c.tags} className="mt-1" />
                </td>
                <td className="px-3 py-2">{c.defaultStaff}</td>
                <td className="px-3 py-2 text-muted-foreground">
                  {c.mapping
                    ? c.mapping.active
                      ? `Yes: ${c.mapping.staff || "nobody"}${c.mapping.reviewer ? `, reviewer ${c.mapping.reviewer}` : ""}, from ${c.mapping.start}${c.mapping.end ? ` to ${c.mapping.end}` : ""}`
                      : "Switched off"
                    : "No"}
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                  No active clients match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableScroll>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || pickedCount === 0}>
          {pending ? "Applying…" : `Apply ${typeName} to ${pickedCount} client${pickedCount === 1 ? "" : "s"}`}
        </Button>
        {pickedCount > 0 && (
          <Button type="button" variant="ghost" onClick={() => setPicked(new Set())}>
            Untick all
          </Button>
        )}
        {pickedHidden.length > 0 && (
          <span className="text-sm text-amber-700">
            Includes {pickedHidden.length} ticked client{pickedHidden.length === 1 ? "" : "s"} not in the list above.
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        For a GST return, a client with more than one GSTIN gets it for each GSTIN whose Monthly / QRMP / Composition
        setting fits. Change this on the client&apos;s Compliances tab.
      </p>
    </form>
  );
}
