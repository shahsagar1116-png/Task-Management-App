"use client";

import { startTransition, useActionState, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { SortHeader } from "@/components/ui/sort-header";
import { Tags } from "@/components/ui/tag";
import { cn } from "@/lib/utils";
import { NO_TAG, sortClients, type ClientSort } from "@/lib/clients";
import { currentReviewers, type ReviewerClient } from "@/lib/reviewers";
import { bulkReviewers, type ReviewerBulkState } from "../actions";

type Person = { id: string; name: string };
type Client = ReviewerClient & { id: string; name: string; code: string | null; tags: string[] };
type TypeOption = { id: string; code: string; name: string; category: string };

export function ReviewerForm({
  types,
  initialType,
  clients,
  users,
  reviewers,
  canEditClients,
  canChangeTasks,
}: {
  types: TypeOption[];
  initialType: string;
  clients: Client[];
  users: Person[];
  reviewers: Person[];
  canEditClients: boolean;
  canChangeTasks: boolean;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [state, action, pending] = useActionState<ReviewerBulkState, FormData>(async (prev, fd) => {
    const r = await bulkReviewers(prev, fd);
    if (!r.error) setPicked(new Set());
    return r;
  }, {});
  const [scope, setScope] = useState<"types" | "client">("types");
  const [chosen, setChosen] = useState<Set<string>>(new Set(types.some((t) => t.id === initialType) ? [initialType] : []));
  const [reviewer, setReviewer] = useState("");
  const [tasks, setTasks] = useState(true);
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [doer, setDoer] = useState("");
  const [now, setNow] = useState("");
  const [sort, setSort] = useState<ClientSort>("name");

  const own = scope === "client";
  const name = useMemo(() => new Map(users.map((u) => [u.id, u.name])), [users]);
  const typeCode = useMemo(() => new Map(types.map((t) => [t.id, t.code])), [types]);
  const categories = [...new Set(types.map((t) => t.category))];
  const tagChoices = useMemo(() => [...new Set(clients.flatMap((c) => c.tags))].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })), [clients]);

  // Clients this change can apply to, with who does and reviews the work now.
  const eligible = useMemo(
    () =>
      clients
        .map((c) => ({ ...c, lines: own ? [{ staff: c.staff, reviewer: c.reviewer, types: [] as string[] }] : currentReviewers(c, chosen) }))
        .filter((c) => c.lines.length > 0),
    [clients, own, chosen],
  );
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (want: string, id: string | null) => !want || (want === "none" ? !id : id === want);
  const shown = sortClients(
    eligible.filter(
      (c) =>
        words.every((w) => `${c.name} ${c.code ?? ""}`.toLowerCase().includes(w)) &&
        (!tag || (tag === NO_TAG ? c.tags.length === 0 : c.tags.includes(tag))) &&
        c.lines.some((l) => matches(doer, l.staff) && matches(now, l.reviewer)),
    ),
    sort,
  );
  // Ticked clients stay ticked when a filter hides them, and are still changed.
  const pickedAll = eligible.filter((c) => picked.has(c.id));
  const pickedShown = shown.filter((c) => picked.has(c.id)).length;
  const hidden = pickedAll.length - pickedShown;
  const allPicked = shown.length > 0 && pickedShown === shown.length;
  const reviewsOwn = pickedAll.filter((c) => c.lines.some((l) => l.staff && l.staff === (reviewer === "none" && !own ? c.reviewer : reviewer))).length;

  const flip = (set: Set<string>, ids: string[], on: boolean) => {
    const n = new Set(set);
    for (const id of ids) {
      if (on) n.add(id);
      else n.delete(id);
    }
    return n;
  };
  const people = (
    <>
      <option value="">Anyone</option>
      <option value="none">Nobody</option>
      {users.map((u) => (
        <option key={u.id} value={u.id}>
          {u.name}
        </option>
      ))}
    </>
  );

  return (
    <form
      // Sent by hand so the choices stay after saving (a form action would clear them).
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData();
        fd.set("scope", scope);
        fd.set("reviewer", reviewer);
        if (tasks) fd.set("tasks", "on");
        for (const c of pickedAll) fd.append("client", c.id);
        for (const t of chosen) fd.append("type", t);
        startTransition(() => action(fd));
      }}
      className="flex flex-col gap-4"
    >
      <Card>
        <CardHeader>
          <CardTitle>1. Which work, and who reviews it</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          {canEditClients && (
            <div className="flex flex-col gap-2">
              <label className="flex items-start gap-2">
                <input type="radio" name="scope" className="mt-0.5" checked={!own} onChange={() => setScope("types")} />
                Only the compliances I tick below
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="scope"
                  className="mt-0.5"
                  checked={own}
                  onChange={() => {
                    setScope("client");
                    if (reviewer === "none") setReviewer("");
                  }}
                />
                <span>
                  The client&apos;s reviewer
                  <span className="block text-xs text-muted-foreground">
                    Reviews everything of the client except compliances that have their own reviewer.
                  </span>
                </span>
              </label>
            </div>
          )}

          {!own && (
            <div className="flex flex-col gap-2 rounded-xl border p-3">
              {types.length === 0 && <p className="text-muted-foreground">No compliance is mapped to a client yet.</p>}
              {categories.map((cat) => {
                const ids = types.filter((t) => t.category === cat).map((t) => t.id);
                const all = ids.every((id) => chosen.has(id));
                return (
                  <div key={cat} className="flex flex-col gap-1 sm:flex-row sm:gap-3">
                    <label className="flex w-32 shrink-0 items-center gap-2 self-start font-medium">
                      <input type="checkbox" checked={all} onChange={() => setChosen((s) => flip(s, ids, !all))} aria-label={`All ${cat}`} />
                      {cat}
                    </label>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pl-6 sm:pl-0">
                      {types
                        .filter((t) => t.category === cat)
                        .map((t) => (
                          <label key={t.id} className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={chosen.has(t.id)}
                              onChange={(e) => setChosen((s) => flip(s, [t.id], e.target.checked))}
                            />
                            {t.name}
                          </label>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div className="flex w-full flex-col gap-1.5 sm:w-64">
              <Label htmlFor="new-reviewer">New reviewer</Label>
              <Select id="new-reviewer" value={reviewer} onChange={(e) => setReviewer(e.target.value)}>
                <option value="">Choose a person</option>
                {reviewers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
                <option value="none">{own ? "Nobody" : "Same as the client's reviewer"}</option>
              </Select>
            </div>
            {canChangeTasks && (
              <label className="flex items-start gap-2 sm:pb-2">
                <input type="checkbox" className="mt-0.5" checked={tasks} onChange={(e) => setTasks(e.target.checked)} />
                Also change open tasks already created
              </label>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Tick the clients</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!own && chosen.size === 0 ? (
            <p className="text-sm text-muted-foreground">Tick a compliance above to see its clients.</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="find">Find a client</Label>
                  <Input
                    id="find"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                    placeholder="Name or code"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="show-tag">Tagged</Label>
                  <Select id="show-tag" value={tag} onChange={(e) => setTag(e.target.value)}>
                    <option value="">Any tag</option>
                    <option value={NO_TAG}>No tag</option>
                    {tagChoices.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="doer">{own ? "Assigned staff" : "Work done by"}</Label>
                  <Select id="doer" value={doer} onChange={(e) => setDoer(e.target.value)}>
                    {people}
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="now">Reviewer now</Label>
                  <Select id="now" value={now} onChange={(e) => setNow(e.target.value)}>
                    {people}
                  </Select>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-left sm:min-w-[620px] text-sm">
                  <thead className="border-b bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="w-10 px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label="Tick all clients listed"
                          checked={allPicked}
                          onChange={() => setPicked((p) => flip(p, shown.map((c) => c.id), !allPicked))}
                        />
                      </th>
                      <SortHeader column="code" label="Code" sort={sort} onSort={setSort} className="px-3 py-2 font-medium" />
                      <SortHeader column="name" label="Client" sort={sort} onSort={setSort} className="px-3 py-2 font-medium" />
                      <th className="hidden px-3 py-2 font-medium sm:table-cell">{own ? "Assigned staff" : "Work done by"}</th>
                      <th className="hidden px-3 py-2 font-medium sm:table-cell">Reviewer now</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {shown.map((c) => (
                      <tr key={c.id} className="align-top hover:bg-muted/40" onClick={() => setPicked((p) => flip(p, [c.id], !p.has(c.id)))}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Tick ${c.name}`}
                            checked={picked.has(c.id)}
                            onChange={(e) => setPicked((p) => flip(p, [c.id], e.target.checked))}
                            onClick={(e) => e.stopPropagation()}
                          />
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">{c.code}</td>
                        <td className="px-3 py-2">
                          {c.name}
                          <Tags tags={c.tags} className="mt-1" />
                          {/* Phones: the last two columns, under the name */}
                          {c.lines.map((l, i) => (
                            <div key={i} className="mt-1 text-xs text-muted-foreground sm:hidden">
                              {c.lines.length > 1 && `${l.types.map((t) => typeCode.get(t)).join(", ")}: `}
                              {(l.staff && name.get(l.staff)) || "Nobody"}, reviewed by {(l.reviewer && name.get(l.reviewer)) || "nobody"}
                            </div>
                          ))}
                        </td>
                        <td className="hidden px-3 py-2 sm:table-cell">
                          {c.lines.map((l, i) => (
                            <div key={i}>{(l.staff && name.get(l.staff)) || "Nobody"}</div>
                          ))}
                        </td>
                        <td className="hidden px-3 py-2 sm:table-cell">
                          {c.lines.map((l, i) => (
                            <div key={i}>
                              {(l.reviewer && name.get(l.reviewer)) || "Nobody"}
                              {c.lines.length > 1 && (
                                <span className="text-xs text-muted-foreground"> ({l.types.map((t) => typeCode.get(t)).join(", ")})</span>
                              )}
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))}
                    {shown.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                          No clients match.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {state.error && <Alert tone="error">{state.error}</Alert>}
          {state.done && <Alert tone="success">{state.done}</Alert>}
          {reviewsOwn > 0 && (
            <p className="text-sm font-medium text-amber-700">
              Please check: for {reviewsOwn} ticked client{reviewsOwn === 1 ? "" : "s"}, the new reviewer also does the work.
            </p>
          )}
          <div
            className={cn(
              "z-10 flex flex-wrap items-center gap-3 rounded-xl border bg-white p-3",
              pickedAll.length > 0 && "sticky bottom-20 shadow-lg sm:bottom-3",
            )}
          >
            <Button type="submit" disabled={pending || !reviewer || pickedAll.length === 0}>
              {pending ? "Changing…" : `Change reviewer for ${pickedAll.length} client${pickedAll.length === 1 ? "" : "s"}`}
            </Button>
            {pickedAll.length > 0 && (
              <Button type="button" variant="ghost" onClick={() => setPicked(new Set())}>
                Untick all
              </Button>
            )}
            {pickedAll.length > 0 && !reviewer && <span className="text-sm text-muted-foreground">Choose the new reviewer above.</span>}
            {hidden > 0 && (
              <span className="text-sm text-amber-700">
                Includes {hidden} ticked client{hidden === 1 ? "" : "s"} not in the list above.
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
