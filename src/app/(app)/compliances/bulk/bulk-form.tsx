"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { bulkMap, type BulkFormState } from "../actions";
import { Tags } from "@/components/ui/tag";

export type BulkClient = {
  id: string;
  name: string;
  code: string | null;
  tags: string[];
  defaultStaff: string;
  mapping: { active: boolean; staff: string; start: string; end: string } | null;
};

export function BulkForm({
  typeId,
  typeName,
  clients,
  staff,
  periods,
  defaultStart,
}: {
  typeId: string;
  typeName: string;
  clients: BulkClient[];
  staff: { id: string; name: string }[];
  periods: string[];
  defaultStart: string;
}) {
  const [state, action, pending] = useActionState<BulkFormState, FormData>(bulkMap, {});
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const allPicked = clients.length > 0 && picked.size === clients.length;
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

      <div className="grid gap-3 sm:grid-cols-3">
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

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="border-b bg-muted/50 text-muted-foreground">
            <tr>
              <th className="w-10 px-3 py-2">
                <input
                  type="checkbox"
                  aria-label="Tick all"
                  checked={allPicked}
                  onChange={() => setPicked(allPicked ? new Set() : new Set(clients.map((c) => c.id)))}
                />
              </th>
              <th className="px-3 py-2 font-medium">Code</th>
              <th className="px-3 py-2 font-medium">Client</th>
              <th className="px-3 py-2 font-medium">Assigned staff</th>
              <th className="px-3 py-2 font-medium">Already mapped?</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {clients.map((c) => (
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
                      ? `Yes: ${c.mapping.staff || "nobody"}, from ${c.mapping.start}${c.mapping.end ? ` to ${c.mapping.end}` : ""}`
                      : "Switched off"
                    : "No"}
                </td>
              </tr>
            ))}
            {clients.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                  No active clients match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending || picked.size === 0}>
          {pending ? "Applying…" : `Apply ${typeName} to ${picked.size} client${picked.size === 1 ? "" : "s"}`}
        </Button>
        <span className="text-sm text-muted-foreground">{clients.length} client(s) listed</span>
      </div>
      <p className="text-xs text-muted-foreground">
        For a GST return, a client with more than one GSTIN gets it for each GSTIN whose Monthly / QRMP setting fits (all of
        them if none is set). Change this on the client&apos;s Compliances tab.
      </p>
    </form>
  );
}
