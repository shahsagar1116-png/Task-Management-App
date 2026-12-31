import Form from "next/form";
import Link from "next/link";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { CLIENT_TYPES, CLIENT_TYPE_LABELS, TAG_MAX_LENGTH, cleanTag } from "@/lib/clients";
import { gstFitsClient, isCompositionReturn, type GstinInfo } from "@/lib/gst";
import { FREQUENCY_LABELS, defaultStartPeriod, periodOptions } from "@/lib/compliance";
import { openExtensions } from "@/lib/compliance-db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { NotAllowed } from "../../not-allowed";
import { tagLiteral } from "../../clients/query";
import { pageLists } from "../../page-lists";
import { BulkForm, type BulkClient } from "./bulk-form";
import { TypeSelect } from "./type-select";

export const metadata = { title: "Map compliance to many clients" };

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function BulkMapPage({ searchParams }: { searchParams: Promise<Params> }) {
  const listsP = pageLists({ types: true, staff: true, tags: true });
  const [session, sp] = await Promise.all([requireSession(), searchParams]);
  if (!can(session, "compliance_mapping")) return <NotAllowed who="someone allowed to map compliances" />;
  const typeId = one(sp.type);
  const q = one(sp.q).trim().slice(0, 100);
  const ctype = one(sp.ctype);
  const staffF = one(sp.staff);
  const tagF = cleanTag(one(sp.tag)).slice(0, TAG_MAX_LENGTH);
  const show = one(sp.show) || "all"; // all | unmapped | mapped

  const supabase = await createClient();
  const [{ types, staff, tags }, extended] = await Promise.all([listsP, openExtensions(supabase)]);
  const mappable = types.filter((t) => t.frequency !== "one-time");
  const type = mappable.find((t) => t.id === typeId);
  const staffName = new Map(staff.map((s) => [s.id, s.name]));

  let clients: BulkClient[] = [];
  let truncated = false;
  let otherScheme = 0; // left out: composition return for a regular client, or the reverse
  if (type) {
    const buildClients = () => {
      let query = supabase
        .from("clients")
        .select("id, name, client_code, default_staff_id, tags, gstins, gstin_info")
        .eq("is_deleted", false)
        .eq("active", true);
      if ((CLIENT_TYPES as readonly string[]).includes(ctype)) query = query.eq("type", ctype);
      if (staffF === "none") query = query.is("default_staff_id", null);
      else if (/^[0-9a-f-]{36}$/i.test(staffF)) query = query.eq("default_staff_id", staffF);
      if (tagF) query = query.filter("tags", "cs", tagLiteral(tagF));
      for (const w of q.toLowerCase().replace(/[%_*\\]/g, " ").split(/\s+/).filter(Boolean)) {
        query = query.ilike("search_text", `%${w}%`);
      }
      return query.order("name").order("id");
    };
    const [{ data }, { data: maps }] = await Promise.all([
      fetchAll<{ id: string; name: string; client_code: string | null; default_staff_id: string | null; tags: string[]; gstins: string[]; gstin_info: GstinInfo | null }>(buildClients, 2001),
      fetchAll<{ client_id: string; assigned_to: string | null; start_period: string | null; end_period: string | null; active: boolean }>(() =>
        supabase
          .from("client_compliances")
          .select("client_id, assigned_to, start_period, end_period, active")
          .eq("compliance_type_id", type.id)
          .eq("is_deleted", false)
          .order("id"),
      ),
    ]);
    truncated = data.length > 2000;
    const mapBy = new Map(maps.map((m) => [m.client_id, m]));

    const listed = data.slice(0, 2000);
    const suited = type.category === "GST"
      ? listed.filter((c) => mapBy.get(c.id)?.active || gstFitsClient(type.code, c.gstins, c.gstin_info))
      : listed;
    otherScheme = listed.length - suited.length;
    clients = suited.map((c) => {
      const m = mapBy.get(c.id);
      return {
        id: c.id,
        name: c.name,
        code: c.client_code,
        tags: c.tags ?? [],
        defaultStaff: c.default_staff_id ? (staffName.get(c.default_staff_id) ?? "") : "",
        mapping: m
          ? {
              active: m.active,
              staff: m.assigned_to ? (staffName.get(m.assigned_to) ?? "") : "",
              start: m.start_period ?? "",
              end: m.end_period ?? "",
            }
          : null,
      };
    });
    if (show === "unmapped") clients = clients.filter((c) => !c.mapping?.active);
    if (show === "mapped") clients = clients.filter((c) => c.mapping?.active);
  }

  const done = one(sp.done);
  const updated = one(sp.updated);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/compliances" className="text-sm text-muted-foreground hover:underline">
          ← Compliance types
        </Link>
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Map a compliance to many clients</h1>
      </div>

      {done !== "" && type && (
        <Alert tone="success">
          {type.name} applied: {done} client(s) newly mapped{Number(updated) > 0 ? `, ${updated} updated` : ""}. Tasks
          are made by the 7 AM daily job for periods due in the next 30 days, or now with{" "}
          <Link href="/tasks/generate" className="font-medium underline">
            Generate tasks
          </Link>
          .
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>1. Choose the compliance and find the clients</CardTitle>
        </CardHeader>
        <CardContent>
          <Form key={JSON.stringify(sp)} action="/compliances/bulk" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="flex flex-col gap-1.5 lg:col-span-2">
              <Label htmlFor="type">Compliance</Label>
              <TypeSelect
                key={type?.id ?? ""}
                defaultValue={type?.id ?? ""}
                options={mappable.map((t) => ({ id: t.id, label: `${t.name} (${FREQUENCY_LABELS[t.frequency]})` }))}
              />
            </div>
            <div className="flex flex-col gap-1.5 lg:col-span-2">
              <Label htmlFor="q">Search clients</Label>
              <Input id="q" name="q" defaultValue={q} placeholder="Name, code, PAN or GSTIN" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ctype">Client type</Label>
              <Select id="ctype" name="ctype" defaultValue={ctype}>
                <option value="">All types</option>
                {CLIENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {CLIENT_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff">Client&apos;s assigned staff</Label>
              <Select id="staff" name="staff" defaultValue={staffF}>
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
              <Label htmlFor="tag">Client tag</Label>
              <Select id="tag" name="tag" defaultValue={tagF}>
                <option value="">Any tag</option>
                {tags.map((t) => (
                  <option key={t.tag} value={t.tag}>
                    {t.tag} ({t.clients})
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="show">Show</Label>
              <Select id="show" name="show" defaultValue={show}>
                <option value="all">All active clients</option>
                <option value="unmapped">Not yet mapped</option>
                <option value="mapped">Already mapped</option>
              </Select>
            </div>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
              <Button type="submit">Show clients</Button>
              <Link href="/compliances/bulk" className={buttonVariants({ variant: "ghost" })}>
                Clear
              </Link>
            </div>
          </Form>
        </CardContent>
      </Card>

      {type && (
        <Card>
          <CardHeader>
            <CardTitle>2. Tick the clients and apply {type.name}</CardTitle>
            <CardDescription>
              Clients already mapped are updated with the staff and periods you choose here.
              {otherScheme > 0 &&
                (isCompositionReturn(type.code)
                  ? ` ${otherScheme} client(s) are not listed because no GSTIN of theirs is set to Composition (set it with Edit on the client's page).`
                  : ` ${otherScheme} client(s) are not listed because they are composition clients.`)}
              {truncated && " Only the first 2,000 clients are shown; use the filters to narrow the list."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <BulkForm
              typeId={type.id}
              typeName={type.name}
              clients={clients}
              staff={staff.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name }))}
              periods={periodOptions(type)}
              defaultStart={defaultStartPeriod(type, undefined, extended.get(type.id))}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
