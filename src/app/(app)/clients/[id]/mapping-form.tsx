"use client";

import { TableScroll } from "@/components/ui/table-scroll";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { StepsEditor } from "@/components/ui/steps-editor";
import { saveClientMappings, type MappingFormState } from "../../compliances/actions";

export type MappingRow = {
  typeId: string;
  name: string;
  category: string;
  frequency: string;
  on: boolean;
  staff: string;
  /** The compliance's own reviewer, or "" for the client's reviewer. */
  reviewer: string;
  start: string;
  end: string;
  periods: string[];
  /** GST compliance of a client with more than one GSTIN: the ticked GSTINs. Otherwise null. */
  gstins: string[] | null;
  /** Set when this GST return does not suit the client's Composition setting. */
  schemeNote: string | null;
  /** Work steps of this compliance and what differs for this client; null when it has none. */
  steps: { standard: { id: string; name: string; on: boolean }[]; extra: string[] } | null;
};

/** Partners and managers: tick the compliances that apply to this client (M1, M3). */
export function MappingForm({
  clientId,
  rows,
  staff,
  reviewers,
  clientReviewer,
  canChangeTasks,
  gstins,
}: {
  clientId: string;
  rows: MappingRow[];
  staff: { id: string; name: string }[];
  reviewers: { id: string; name: string }[];
  clientReviewer: { id: string; name: string } | null;
  canChangeTasks: boolean;
  gstins: { gstin: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<MappingFormState & { n?: number }, FormData>(
    async (prev, fd) => ({ ...(await saveClientMappings(prev, fd)), n: (prev.n ?? 0) + 1 }),
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-4">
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
        <Alert tone="success">
          {state.saved ? `Saved ${state.saved} change(s).` : "No changes to save."}
          {!!state.tasks && ` Reviewer changed on ${state.tasks} open task${state.tasks === 1 ? "" : "s"}.`}
          {!!state.stepTasks && ` Steps changed on ${state.stepTasks} open task${state.stepTasks === 1 ? "" : "s"}.`}
        </Alert>
      )}
      <p className="text-sm text-muted-foreground">
        Tick each compliance that applies to this client, choose who does it, who reviews it and the first period. Tasks are
        created from the start period onwards (and stop after the end period, if one is set).
        {gstins.length > 1 && " For GST returns, tick the GSTINs it applies to: each GSTIN gets its own task."}
      </p>
      <TableScroll>
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="w-10 py-2 pr-2 font-medium">Applies</th>
              <th className="py-2 pr-4 font-medium">Compliance</th>
              <th className="py-2 pr-4 font-medium">Frequency</th>
              <th className="py-2 pr-4 font-medium">Assigned to</th>
              <th className="py-2 pr-4 font-medium">Reviewer</th>
              <th className="py-2 pr-4 font-medium">From period</th>
              <th className="py-2 font-medium">To period (optional)</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <Row
                key={`${r.typeId}-${state.n ?? 0}`}
                r={r}
                staff={staff}
                reviewers={reviewers}
                clientReviewer={clientReviewer}
                gstins={gstins}
              />
            ))}
          </tbody>
        </table>
      </TableScroll>
      {canChangeTasks && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="reviewer_tasks" defaultChecked className="mt-0.5" />
          When I change a reviewer, also change it on open tasks already created
        </label>
      )}
      {rows.some((r) => r.steps) && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="steps_tasks" defaultChecked className="mt-0.5" />
          When I change steps, also change them on open tasks already created (ticked steps are kept)
        </label>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save compliances"}
        </Button>
      </div>
    </form>
  );
}

const small = "h-8 min-w-[130px] text-xs";

function Row({
  r,
  staff,
  reviewers,
  clientReviewer,
  gstins,
}: {
  r: MappingRow;
  staff: { id: string; name: string }[];
  reviewers: { id: string; name: string }[];
  clientReviewer: { id: string; name: string } | null;
  gstins: { gstin: string; name: string }[];
}) {
  // Only for the "same person" note. The fields keep their own value: React resets a
  // form after saving, which would show a select with value={...} on its first option.
  const [on, setOn] = useState(r.on);
  const [doer, setDoer] = useState(r.staff);
  const [reviewer, setReviewer] = useState(r.reviewer);
  return (
    <tr>
      <td className="py-2 pr-2">
        <input type="checkbox" name={`on_${r.typeId}`} defaultChecked={r.on} onChange={(e) => setOn(e.target.checked)} aria-label={r.name} />
      </td>
      <td className="py-2 pr-4">
        {r.name} <span className="text-xs text-muted-foreground">{r.category}</span>
        {r.schemeNote && (
          <div className={r.on ? "text-xs font-medium text-amber-700" : "text-xs text-muted-foreground"}>
            {r.on ? `Please check: ${r.schemeNote.charAt(0).toLowerCase()}${r.schemeNote.slice(1)}` : r.schemeNote}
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
        {r.steps && <ClientSteps typeId={r.typeId} steps={r.steps} />}
      </td>
      <td className="py-2 pr-4 capitalize">{r.frequency}</td>
      <td className="py-2 pr-4">
        <Select name={`staff_${r.typeId}`} defaultValue={r.staff} onChange={(e) => setDoer(e.target.value)} className={small}>
          <option value="">— nobody —</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </td>
      <td className="py-2 pr-4">
        <Select
          name={`reviewer_${r.typeId}`}
          defaultValue={r.reviewer}
          onChange={(e) => setReviewer(e.target.value)}
          className={small}
          aria-label={`Reviewer of ${r.name}`}
        >
          <option value="">Client&apos;s reviewer ({clientReviewer?.name ?? "not set"})</option>
          {reviewers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        {on && doer && doer === (reviewer || clientReviewer?.id) && (
          <div className="mt-1 text-xs font-medium text-amber-700">Same person does and reviews it</div>
        )}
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
  );
}

/** The compliance's work steps for this client: untick what does not apply, add what is extra. */
function ClientSteps({ typeId, steps }: { typeId: string; steps: NonNullable<MappingRow["steps"]> }) {
  const off = steps.standard.filter((s) => !s.on).length;
  const count = steps.standard.length - off + steps.extra.length;
  return (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer text-indigo-600 hover:underline">
        {count} step{count === 1 ? "" : "s"}
        {(off > 0 || steps.extra.length > 0) && (
          <span className="text-muted-foreground">
            {" "}
            ({[off ? `${off} left out` : "", steps.extra.length ? `${steps.extra.length} extra` : ""].filter(Boolean).join(", ")})
          </span>
        )}
      </summary>
      <div className="mt-1.5 flex min-w-[17rem] max-w-sm flex-col gap-1.5 rounded-lg border bg-slate-50/70 p-2.5">
        {steps.standard.map((s) => (
          <label key={s.id} className="flex items-center gap-2">
            <input type="hidden" name={`steplist_${typeId}`} value={s.id} />
            <input type="checkbox" name={`step_${typeId}`} value={s.id} defaultChecked={s.on} className="size-3.5" />
            {s.name}
          </label>
        ))}
        <p className="mt-1 text-muted-foreground">Extra steps only for this client:</p>
        <StepsEditor name={`stepextra_${typeId}`} initial={steps.extra.map((name) => ({ name }))} addLabel="Add extra step" max={20} reorder={false} />
      </div>
    </details>
  );
}
