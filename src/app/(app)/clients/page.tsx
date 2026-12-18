import Form from "next/form";
import Link from "next/link";
import { Avatar, Person } from "@/components/ui/avatar";
import { MobileCollapse } from "@/components/ui/mobile-collapse";
import { requireSession, can } from "@/lib/session";
import { CLIENT_TYPES, CLIENT_TYPE_LABELS } from "@/lib/clients";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { PAGE_SIZE, findClients, firmGroups, firmStaff, parseFilters, type ClientFilters } from "./query";

export const metadata = { title: "Clients" };

function filterUrl(path: string, f: ClientFilters, changes: Partial<ClientFilters> = {}) {
  const merged = { ...f, ...changes };
  const p = new URLSearchParams();
  if (merged.q) p.set("q", merged.q);
  if (merged.type) p.set("type", merged.type);
  if (merged.group) p.set("group", merged.group);
  if (merged.staff) p.set("staff", merged.staff);
  if (merged.status !== "active") p.set("status", merged.status);
  if (merged.page > 1) p.set("page", String(merged.page));
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Start the lists that don't depend on the login while the login is checked.
  const staffP = firmStaff();
  const groupsP = firmGroups();
  const [session, params] = await Promise.all([requireSession(), searchParams]);
  const canEdit = can(session, "clients_edit");
  const canExport = can(session, "clients_export");
  const canArchive = can(session, "clients_archive");
  const f = parseFilters(params, session);
  const deletedNotice = params.deleted === "1";

  const [{ clients, count, error }, staff, groups] = await Promise.all([findClients(f, { partner: canArchive }), staffP, groupsP]);
  const staffName = new Map(staff.map((s) => [s.id, s.name]));
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const firstShown = count === 0 ? 0 : (f.page - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(count, f.page * PAGE_SIZE);

  const emptyText =
    f.q || f.type || f.group || f.staff || f.status !== "active"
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
          <Form key={JSON.stringify(params)} action="/clients" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="flex flex-col gap-1.5 lg:col-span-2">
              <Label htmlFor="q">Search</Label>
              <Input id="q" name="q" defaultValue={f.q} placeholder="Name, code, PAN or GSTIN" />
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
              <Label htmlFor="group">Group</Label>
              <Select id="group" name="group" defaultValue={f.group}>
                <option value="">All groups</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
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
              <Label htmlFor="status">Show</Label>
              <Select id="status" name="status" defaultValue={f.status}>
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                {canArchive && <option value="deleted">Archived</option>}
              </Select>
            </div>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-6">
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
          </Link>
        ))}
        {clients.length === 0 && (
          <p className="rounded-xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">{emptyText}</p>
        )}
      </div>

      <Card className="hidden sm:block">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Code</th>
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">PAN</th>
                <th className="px-4 py-2 font-medium">GSTIN</th>
                <th className="px-4 py-2 font-medium">Mobile</th>
                <th className="px-4 py-2 font-medium">Group</th>
                <th className="px-4 py-2 font-medium">Assigned staff</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {clients.map((c) => (
                <tr key={c.id} className={cn("hover:bg-muted/40", (!c.active || c.is_deleted) && "text-muted-foreground")}>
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
                  </td>
                  <td className="px-4 py-2">{c.type ? CLIENT_TYPE_LABELS[c.type] : ""}</td>
                  <td className="px-4 py-2 font-mono text-xs">{c.pan}</td>
                  <td className="px-4 py-2 font-mono text-xs">
                    {c.gstins.map((g) => (
                      <div key={g}>{g}</div>
                    ))}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap">{c.mobile}</td>
                  <td className="px-4 py-2">{c.group_name}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{c.default_staff_id ? <Person name={staffName.get(c.default_staff_id) ?? ""} /> : ""}</td>
                </tr>
              ))}
              {clients.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                    {emptyText}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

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
