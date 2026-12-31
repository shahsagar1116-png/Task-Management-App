"use client";

import { startTransition, useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { saveClientMappings, type MappingFormState } from "../../compliances/actions";

export type MappingRow = {
  typeId: string;
  name: string;
  category: string;
  frequency: string;
  on: boolean;
  staff: string;
  start: string;
  end: string;
  periods: string[];
  /** GST compliance of a client with more than one GSTIN: the ticked GSTINs. Otherwise null. */
  gstins: string[] | null;
  /** GST return that suits none of the client's GSTINs, and is not mapped. */
  notForClient: boolean;
  /** Which GSTINs this return is for, when it does not suit the client's GST filing. */
  schemeNote: string | null;
};

/** Partners and managers: tick the compliances that apply to this client (M1, M3). */
export function MappingForm({
  clientId,
  rows,
  staff,
  gstins,
}: {
  clientId: string;
  rows: MappingRow[];
  staff: { id: string; name: string }[];
  gstins: { gstin: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<MappingFormState & { n?: number }, FormData>(
    async (prev, fd) => {
      const next = await saveClientMappings(prev, fd);
      // The rows are drawn again only after a save, so an error keeps what was ticked.
      return { ...next, n: (prev.n ?? 0) + (next.errors ? 0 : 1) };
    },
    {},
  );
  const small = "h-8 min-w-[130px] text-xs";

  return (
    <form
      // Not action={...}: React would clear the ticks when the save returns an error.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="client_id" value={clientId} />
      {state.errors && (
        <Alert tone="error">
          <ul className="list-disc pl-5">
            {state.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Alert>
      )}
      {state.saved !== undefined && !state.errors && (
        <Alert tone="success">{state.saved ? `Saved ${state.saved} change(s).` : "No changes to save."}</Alert>
      )}
      <p className="text-sm text-muted-foreground">
        Tick each compliance that applies to this client, choose who does it and the first period. Tasks are
        created from the start period onwards (and stop after the end period, if one is set).
        {gstins.length > 1 && " For GST returns, tick the GSTINs it applies to: each GSTIN gets its own task."}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="w-10 py-2 pr-2 font-medium">Applies</th>
              <th className="py-2 pr-4 font-medium">Compliance</th>
              <th className="py-2 pr-4 font-medium">Frequency</th>
              <th className="py-2 pr-4 font-medium">Assigned to</th>
              <th className="py-2 pr-4 font-medium">From period</th>
              <th className="py-2 font-medium">To period (optional)</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={`${r.typeId}-${state.n ?? 0}`}>
                <td className="py-2 pr-2">
                  <input type="checkbox" name={`on_${r.typeId}`} defaultChecked={r.on} aria-label={r.name} />
                </td>
                <td className="py-2 pr-4">
                  {r.name} <span className="text-xs text-muted-foreground">{r.category}</span>
                  {r.schemeNote && (
                    <div className={r.on ? "text-xs font-medium text-amber-700" : "text-xs text-muted-foreground"}>
                      {r.notForClient ? <span className="font-medium">Not for this client</span> : "Please check"}: {r.schemeNote}
                    </div>
                  )}
                  {r.gstins && (
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                      {gstins.map((g) => (
                        <label key={g.gstin} className="flex items-center gap-1 text-xs text-muted-foreground" title={g.gstin}>
                          <input
                            type="checkbox"
                            name={`gstin_${r.typeId}`}
                            value={g.gstin}
                            defaultChecked={r.gstins!.includes(g.gstin)}
                            className="size-3.5"
                          />
                          {g.name === g.gstin ? <span className="font-mono">{g.gstin}</span> : g.name}
                        </label>
                      ))}
                    </div>
                  )}
                </td>
                <td className="py-2 pr-4 capitalize">{r.frequency}</td>
                <td className="py-2 pr-4">
                  <Select name={`staff_${r.typeId}`} defaultValue={r.staff} className={small}>
                    <option value="">— nobody —</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </td>
                <td className="py-2 pr-4">
                  <Select name={`start_${r.typeId}`} defaultValue={r.start} className={small}>
                    {r.periods.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </Select>
                </td>
                <td className="py-2">
                  <Select name={`end_${r.typeId}`} defaultValue={r.end} className={small}>
                    <option value="">— no end —</option>
                    {r.periods.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </Select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save compliances"}
        </Button>
      </div>
    </form>
  );
}
