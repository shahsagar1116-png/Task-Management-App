import "server-only";
import { createClient } from "@/lib/supabase/server";
import { listComplianceTypes } from "@/lib/compliance-db";
import type { ComplianceType } from "@/lib/compliance";
import type { Role } from "@/lib/roles";
import { clientOptions, userOptions } from "./tasks/query";
import { firmStaff, firmTags, type FirmTag } from "./clients/query";

type Want = { users?: boolean; staff?: boolean; clients?: boolean; tags?: boolean; types?: boolean };

export type PageLists = {
  /** As userOptions(): firm users for assignee lists and names. */
  users: { id: string; name: string; role: Role; active: boolean }[];
  /** As firmStaff(): firm users with email, for the staff filter and assigned-staff box. */
  staff: { id: string; name: string; email: string; active: boolean }[];
  /** As clientOptions(): active clients for pick lists. */
  clients: { id: string; name: string; client_code: string | null; default_staff_id: string | null }[];
  /** As firmTags(). */
  tags: FirmTag[];
  /** As listComplianceTypes(): not archived, by category then code. */
  types: ComplianceType[];
};

/**
 * The pick lists a page needs, in one request (page_lists in
 * 0019_page_data.sql) instead of one request each. Lists not asked for come
 * back empty. Row Level Security applies as usual.
 */
export async function pageLists(want: Want): Promise<PageLists> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("page_lists", {
    p_users: !!want.users,
    p_staff: !!want.staff,
    p_clients: !!want.clients,
    p_tags: !!want.tags,
    p_types: !!want.types,
  });
  if (!error && data) {
    const d = data as Partial<PageLists>;
    return { users: d.users ?? [], staff: d.staff ?? [], clients: d.clients ?? [], tags: d.tags ?? [], types: d.types ?? [] };
  }

  // Database not updated yet: one request per list, as before.
  const [users, staff, clients, tags, types] = await Promise.all([
    want.users ? userOptions() : [],
    want.staff ? firmStaff() : [],
    want.clients ? clientOptions() : [],
    want.tags ? firmTags() : [],
    want.types ? listComplianceTypes(supabase).then((r) => r.types) : [],
  ]);
  return { users, staff, clients, tags, types };
}
