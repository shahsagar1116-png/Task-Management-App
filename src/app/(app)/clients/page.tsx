import Form from "next/form";
import Link from "next/link";
import { Avatar, Person } from "@/components/ui/avatar";
import { MobileCollapse } from "@/components/ui/mobile-collapse";
import { provisionalSession, requireSession, can } from "@/lib/session";
import { CLIENT_SORT_LABELS, CLIENT_TYPES, CLIENT_TYPE_LABELS, NO_TAG, type ClientSort } from "@/lib/clients";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { SortHeader } from "@/components/ui/sort-header";
import { Tags } from "@/components/ui/tag";
import { PAGE_SIZE, findClients, parseFilters, type ClientFilters } from "./query";
import { pageLists } from "../page-lists";
import { BulkTagForm } from "./bulk-tags";

export const metadata = { title: "Clients" };

function filterUrl(path: string, f: ClientFilters, changes: Partial<ClientFilters> = {}) {
  const merged = { ...f, ...changes };
  const p = new URLSearchParams();
  if (merged.q) p.set("q", merged.q);
  if (merged.type) p.set("type", merged.type);
  if (merged.staff) p.set("staff", merged.staff);
  if (merged.tag) p.set("tag", merged.tag);
  if (merged.status !== "active") p.set("status", merged.status);
  if (merged.sort !== "name") p.set("sort", merged.sort);
  if (merged.page > 1) p.set("page", String(merged.page));
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // One round of requests: the login check, the pick lists (one request) and
  // the client list all start together. The client list starts with filters
  // read as if every option were allowed; if the person's real permissions
  // change them (rare), it is fetched again.
  const paramsP = searchParams;
  const firstP = Promise.all([provisionalSession(), paramsP]).then(([p, params]) => {
    if (!p) return null;
    const f = parseFilters(params, p);
    return findClients(f, { partner: true }).then((res) => ({ f, res }));
  });
  const [session, params, { staff, tags }, first] = await Promise.all([
    requireSession(),
    paramsP,
    pageLists({ staff: true, tags: true }),
    firstP,
  ]);
  const canEdit = can(session, "clients_edit");
  const canExport = can(session, "clients_export");
  const canArchive = can(session, "clients_archive");
  const f = parseFilters(params, session);
  const deletedNotice = params.deleted === "1";

  const { clients, count, error } =
    // (The "partner" option only changes the "All" view, which adds archived clients.)
    first && JSON.stringify(first.f) === JSON.stringify(f) && (canArchive || f.status !== "all")
      ? first.res
      : await findClients(f, { partner: canArchive });
  const tagHref = (t: string) => filterUrl("/clients", f, { tag: t, page: 1 });
  const sortHref = (s: ClientSort) => filterUrl("/clients", f, { sort: s, page: 1 });
  // A tag in the address that no client has any more still shows in the box.
  const tagChoices = f.tag && f.tag !== NO_TAG && !tags.some((t) => t.tag === f.tag) ? [...tags, { tag: f.tag, clients: 0 }] : tags;
  const staffName = new Map(staff.map((s) => [s.id, s.name]));
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const firstShown = count === 0 ? 0 : (f.page - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(count, f.page * PAGE_SIZE);

  const emptyText =
    f.q || f.type || f.staff || f.tag || f.status !== "active"
      ? "No clients match these filters."
      : canEdit
        ? "No clients yet. Add one, or import your client list from Excel."
        : "No clients yet.";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Clients</h1>
        {(canEdit || canExport) && (
          <div className="ml-auto flex flex-wrap gap-2">
            {canEdit && (
              <>
                <Link href="/clients/new" className={buttonVariants()}>
                  Add client
                </Link>
                <Link href="/clients/import" className={buttonVariants({ variant: "outline" })}>
                  Import from Excel
                </Link>
                {can(session, "compliance_mapping") && (
                  <Link href="/compliances/reviewers" className={buttonVariants({ variant: "outline" })}>
                    Change reviewers
                  </Link>
                )}
              </>
            )}
            {canExport && (
              <a href={filterUrl("/clients/export", { ...f, page: 1 })} className={buttonVariants({ variant: "outline" })}>
                Export to Excel
              </a>
            )}
          </div>
        )}
      </div>

      <MobileCollapse label="Search and filters">
      <Card>
        <CardContent className="pt-6">
          <Form key={JSON.stringify(params)} action="/clients" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
            <div className="flex flex-col gap-1.5 lg:col-span-2">
              <Label htmlFor="q">Search</Label>
              <Input id="q" name="q" defaultValue={f.q} placeholder="Name, code, PAN, GSTIN or tag" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="type">Type</Label>
              <Select id="type" name="type" defaultValue={f.type}>
                <option value="">All types</option>
                {CLIENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {CLIENT_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff">Assigned staff</Label>
              <Select id="staff" name="staff" defaultValue={f.staff}>
                <option value="">Anyone</option>
                <option value="none">Not assigned</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tag">Tag</Label>
              <Select id="tag" name="tag" defaultValue={f.tag}>
                <option value="">Any tag</option>
                <option value={NO_TAG}>No tag</option>
                {tagChoices.map((t) => (
                  <option key={t.tag} value={t.tag}>
                    {t.tag} ({t.clients})
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="status">Show</Label>
              <Select id="status" name="status" defaultValue={f.status}>
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                {canArchive && <option value="deleted">Archived</option>}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sort">Sort by</Label>
              <Select id="sort" name="sort" defaultValue={f.sort}>
                {Object.entries(CLIENT_SORT_LABELS).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-7">
              <Button type="submit">Search</Button>
              <Link href="/clients" className={buttonVariants({ variant: "ghost" })}>
                Clear
              </Link>
              <span className="ml-auto text-sm text-muted-foreground">
                {count === 0 ? "No clients" : `Showing ${firstShown}–${lastShown} of ${count}`}
              </span>
            </div>
          </Form>
        </CardContent>
      </Card>
      </MobileCollapse>

      {deletedNotice && <Alert tone="success">Client archived. Choose “Archived” under Show to bring it back.</Alert>}
      {error && <p className="text-sm text-destructive">Could not load clients: {error}</p>}

      {/* Phones: one card per client */}
      <div className="flex flex-col gap-2 sm:hidden">
        {clients.map((c) => (
          <Link
            key={c.id}
            href={`/clients/${c.id}`}
            className={cn(
              "flex flex-col gap-1.5 rounded-2xl border border-slate-200/70 bg-card p-3.5 text-sm shadow-sm",
              (!c.active || c.is_deleted) && "text-muted-foreground",
            )}
          >
            <span className="flex items-start justify-between gap-2">
              <span className="flex items-center gap-2.5 font-medium text-slate-900">
                <Avatar name={c.name} size="md" square className="rounded-lg" />
                {c.name}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{c.client_code}</span>
            </span>
            <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              {c.type && <span>{CLIENT_TYPE_LABELS[c.type]}</span>}
              {c.pan && <span className="font-mono">{c.pan}</span>}
              {c.mobile && <span>{c.mobile}</span>}
              {c.default_staff_id && <span>{staffName.get(c.default_staff_id)}</span>}
              {c.is_deleted ? <span>Archived</span> : !c.active && <span>Inactive</span>}
            </span>
            <Tags tags={c.tags} />
          </Link>
        ))}
        {clients.length === 0 && (
          <p className="rounded-xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">{emptyText}</p>
        )}
      </div>

      {(() => {
        const table = (
      <Card className="hidden sm:block">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b bg-muted/50 text-muted-foreground">
              <tr>
                {canEdit && (
                  <th className="w-10 py-2 pl-4 pr-0">
                    <input type="checkbox" data-all aria-label="Tick all clients on this page" className="size-4 align-middle" />
                  </th>
                )}
                <SortHeader column="code" label="Code" sort={f.sort} href={sortHref} className="px-4 py-2 font-medium" />
                <SortHeader column="name" label="Name" sort={f.sort} href={sortHref} className="px-4 py-2 font-medium" />
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">PAN</th>
                <th className="px-4 py-2 font-medium">GSTIN</th>
                <th className="px-4 py-2 font-medium">Mobile</th>
                <th className="px-4 py-2 font-medium">Assigned staff</th>
                <th className="px-4 py-2 font-medium">Reviewer</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {clients.map((c) => (
                <tr key={c.id} className={cn("hover:bg-muted/40", (!c.active || c.is_deleted) && "text-muted-foreground")}>
                  {canEdit && (
                    <td className="py-2 pl-4 pr-0">
                      {!c.is_deleted && (
                        <input type="checkbox" name="client" value={c.id} aria-label={`Tick ${c.name}`} className="size-4 align-middle" />
                      )}
                    </td>
                  )}
                  <td className="px-4 py-2 whitespace-nowrap">{c.client_code}</td>
                  <td className="px-4 py-2">
                    <Link href={`/clients/${c.id}`} className="inline-flex items-center gap-2.5 font-medium text-slate-900 hover:text-indigo-600">
                      <Avatar name={c.name} size="md" square className="rounded-lg" />
                      {c.name}
                    </Link>
                    {c.is_deleted ? (
                      <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs">Archived</span>
                    ) : (
                      !c.active && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs">Inactive</span>
                    )}
                    <Tags tags={c.tags} hrefFor={tagHref} className="mt-1 pl-[2.625rem]" />
                  </td>
                  <td className="px-4 py-2">{c.type ? CLIENT_TYPE_LABELS[c.type] : ""}</td>
                  <td className="px-4 py-2 font-mono text-xs">{c.pan}</td>
                  <td className="px-4 py-2 font-mono text-xs">
                    {c.gstins.map((g) => (
                      <div key={g}>{g}</div>
                    ))}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap">{c.mobile}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{c.default_staff_id ? <Person name={staffName.get(c.default_staff_id) ?? ""} /> : ""}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{c.default_reviewer_id ? <Person name={staffName.get(c.default_reviewer_id) ?? ""} /> : ""}</td>
                </tr>
              ))}
              {clients.length === 0 && (
                <tr>
                  <td colSpan={canEdit ? 9 : 8} className="px-4 py-8 text-center text-muted-foreground">
                    {emptyText}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
        );
        return canEdit ? <BulkTagForm firmTags={tags.map((t) => t.tag)}>{table}</BulkTagForm> : table;
      })()}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          {f.page > 1 && (
            <Link href={filterUrl("/clients", f, { page: f.page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Previous
            </Link>
          )}
          <span>
            Page {f.page} of {pages}
          </span>
          {f.page < pages && (
            <Link href={filterUrl("/clients", f, { page: f.page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Next
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
