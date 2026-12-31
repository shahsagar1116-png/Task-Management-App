import "server-only";
import { createClient } from "@/lib/supabase/server";
import { CLIENT_COLUMNS, CLIENT_TYPES, NO_TAG, TAG_MAX_LENGTH, cleanTag, parseClientSort, DEFAULT_CODE_FORMAT, type Client, type ClientSort, type ClientType, type CodeFormat } from "@/lib/clients";
import type { Session } from "@/lib/session";
import type { Role } from "@/lib/roles";
import { can } from "@/lib/session";

export type ClientFilters = {
  q: string;
  type: ClientType | "";
  staff: string; // user id, "none" for unassigned, or ""
  tag: string; // a tag, NO_TAG for clients without one, or ""
  status: "active" | "inactive" | "all" | "deleted";
  sort: ClientSort;
  page: number;
};

export const PAGE_SIZE = 100;

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseFilters(params: Params, session: Session): ClientFilters {
  const type = one(params.type);
  const status = one(params.status);
  return {
    q: one(params.q).trim().slice(0, 100),
    type: (CLIENT_TYPES as readonly string[]).includes(type) ? (type as ClientType) : "",
    staff: one(params.staff),
    tag: one(params.tag) === NO_TAG ? NO_TAG : cleanTag(one(params.tag)).slice(0, TAG_MAX_LENGTH),
    // Only someone who may archive clients sees archived ones (to restore them).
    status:
      status === "inactive" || status === "all" || (status === "deleted" && can(session, "clients_archive"))
        ? status
        : "active",
    sort: parseClientSort(one(params.sort)),
    page: Math.max(1, Number.parseInt(one(params.page), 10) || 1),
  };
}

/** Clients matching the filters. Row Level Security limits them to the user's firm. */
export async function findClients(f: ClientFilters, opts: { all?: boolean; partner?: boolean } = {}) {
  const allowArchived = !!opts.partner;
  const supabase = await createClient();
  const build = () => {
    let query = supabase.from("clients").select(CLIENT_COLUMNS, { count: "exact" });
    // "All" shows archived clients too, for a partner (only partners see archived ones).
    if (!(f.status === "all" && allowArchived)) query = query.eq("is_deleted", f.status === "deleted");
    if (f.status === "active") query = query.eq("active", true);
    if (f.status === "inactive") query = query.eq("active", false);
    if (f.type) query = query.eq("type", f.type);
    if (f.staff === "none") query = query.is("default_staff_id", null);
    else if (/^[0-9a-f-]{36}$/i.test(f.staff)) query = query.eq("default_staff_id", f.staff);
    if (f.tag === NO_TAG) query = query.eq("tags", "{}");
    else if (f.tag) query = query.filter("tags", "cs", tagLiteral(f.tag));
    if (f.q) {
      // search_text holds name, code, PAN, GSTINs (and the old group text) in lower case.
      const words = f.q.toLowerCase().replace(/[%_*\\]/g, " ").split(/\s+/).filter(Boolean);
      for (const w of words) query = query.ilike("search_text", `%${w}%`);
    }
    const ascending = !f.sort.startsWith("-");
    if (f.sort === "code" || f.sort === "-code") query = query.order("client_code", { ascending, nullsFirst: false }).order("name");
    else query = query.order("name", { ascending });
    return query.order("id");
  };

  if (opts.all) {
    // Export: read everything, 1,000 rows at a time (the API's page limit).
    const out: Client[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await build().range(from, from + 999).returns<Client[]>();
      if (error) return { clients: out, count: out.length, error: error.message };
      out.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    return { clients: out, count: out.length, error: null };
  }

  const from = (f.page - 1) * PAGE_SIZE;
  const { data, count, error } = await build().range(from, from + PAGE_SIZE - 1).returns<Client[]>();
  return { clients: data ?? [], count: count ?? 0, error: error?.message ?? null };
}

/** A Postgres array holding one tag, for a "contains" filter. Tags never hold quotes or backslashes (cleanTag). */
export function tagLiteral(tag: string) {
  return `{"${tag}"}`;
}

export type FirmTag = { id: string; tag: string; clients: number };

/** The firm's tags (Settings > Client tags), A to Z, with how many clients carry each. */
export async function firmTags(): Promise<FirmTag[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("client_tags");
  return (data as FirmTag[] | null) ?? [];
}

/** Active users of the firm, for the staff filter and the assigned-staff box. */
export async function firmStaff() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("users")
    .select("id, name, email, role, active")
    .eq("is_deleted", false)
    .order("name")
    .returns<{ id: string; name: string; email: string; role: Role; active: boolean }[]>();
  return data ?? [];
}


/** How new client codes look for this firm (set by the partner under Settings > Firm). */
export async function firmCodeFormat(): Promise<CodeFormat> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("firms")
    .select("client_code_prefix, client_code_digits")
    .maybeSingle<{ client_code_prefix: string; client_code_digits: number }>();
  if (!data) return DEFAULT_CODE_FORMAT;
  return { prefix: data.client_code_prefix, digits: data.client_code_digits };
}
