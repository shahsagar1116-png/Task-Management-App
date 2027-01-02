// Client mix (Clients > Client mix, partner only): who the firm's clients are
// (type) and what it does for them (compliance). Pure functions, so they can be
// tested without a database.
import type { ClientType } from "@/lib/clients";
import type { Category } from "@/lib/compliance";

export type MixClient = { id: string; name: string; code: string | null; type: ClientType | null };
export type MixCompliance = { id: string; code: string; name: string; category: Category };
/** A client type, or "none" for clients whose type is blank. */
export type MixType = ClientType | "none";
/** The clients behind each number, so a click can list them. */
export type MixRow = { all: string[]; byType: Partial<Record<MixType, string[]>> };
export type ClientMix = {
  clients: MixClient[];
  /** Types that have clients, largest first ("none" always last). */
  types: { type: MixType; clients: string[] }[];
  /** Kinds of work, in the app's usual order. A client counts once per kind however many returns it has. */
  categories: (MixRow & { category: Category; compliances: (MixRow & MixCompliance)[] })[];
  /** Clients with no compliance at all. */
  unmapped: MixRow;
  /** Compliances nobody has. */
  unused: MixCompliance[];
};

export function buildClientMix(opts: {
  /** Active clients. */
  clients: MixClient[];
  compliances: MixCompliance[];
  /** Compliances switched on for a client and not ended. */
  mappings: { client_id: string; compliance_type_id: string }[];
  /** The order kinds of work are shown in (CATEGORIES). */
  categoryOrder: readonly Category[];
}): ClientMix {
  const clients = [...opts.clients].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id));
  const typeOf = (c: MixClient): MixType => c.type ?? "none";
  // Rows always list clients in name order.
  const row = (has: (id: string) => boolean): MixRow => {
    const out: MixRow = { all: [], byType: {} };
    for (const c of clients) {
      if (!has(c.id)) continue;
      out.all.push(c.id);
      (out.byType[typeOf(c)] ??= []).push(c.id);
    }
    return out;
  };

  const known = new Set(opts.compliances.map((t) => t.id));
  const byCompliance = new Map<string, Set<string>>();
  const mapped = new Set<string>();
  for (const m of opts.mappings) {
    if (!known.has(m.compliance_type_id)) continue;
    const set = byCompliance.get(m.compliance_type_id) ?? new Set<string>();
    set.add(m.client_id);
    byCompliance.set(m.compliance_type_id, set);
    mapped.add(m.client_id);
  }

  const categories: ClientMix["categories"] = [];
  const unused: MixCompliance[] = [];
  for (const category of opts.categoryOrder) {
    const rows: (MixRow & MixCompliance)[] = [];
    for (const t of opts.compliances) {
      if (t.category !== category) continue;
      const r = row((id) => !!byCompliance.get(t.id)?.has(id));
      if (r.all.length) rows.push({ ...t, ...r });
      else unused.push(t);
    }
    if (!rows.length) continue;
    rows.sort((a, b) => b.all.length - a.all.length || a.name.localeCompare(b.name, "en"));
    const inCategory = new Set(rows.flatMap((r) => r.all));
    categories.push({ category, ...row((id) => inCategory.has(id)), compliances: rows });
  }

  const types = Object.entries(row(() => true).byType)
    .map(([type, ids]) => ({ type: type as MixType, clients: ids }))
    .sort((a, b) => Number(a.type === "none") - Number(b.type === "none") || b.clients.length - a.clients.length);

  return { clients, types, categories, unmapped: row((id) => !mapped.has(id)), unused };
}

/** Share of the whole as text: "34%", "<1%" for a small share. */
export function share(part: number, whole: number): string {
  if (!whole || !part) return "0%";
  const p = (part / whole) * 100;
  return p < 1 ? "<1%" : `${Math.round(p)}%`;
}
