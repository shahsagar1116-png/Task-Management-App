// Columns of the client list and how the list is sorted by them. The set-up
// each person makes (shown, order, width) is in table-columns.ts.
import type { Client } from "@/lib/clients";
import type { ColumnSet } from "@/lib/table-columns";

export const CLIENT_LIST_COLUMNS = [
  // key, heading, starting width in pixels, shown to begin with
  { key: "name", label: "Name", width: 260, shown: true },
  { key: "code", label: "Code", width: 90, shown: true },
  { key: "type", label: "Type", width: 105, shown: true },
  { key: "tags", label: "Tags", width: 165, shown: true },
  { key: "pan", label: "PAN", width: 120, shown: true },
  { key: "gstin", label: "GSTIN", width: 165, shown: true },
  { key: "filing", label: "GST filing", width: 150, shown: false },
  { key: "mobile", label: "Mobile", width: 135, shown: true },
  { key: "staff", label: "Assigned staff", width: 150, shown: true },
  { key: "reviewer", label: "Reviewer", width: 150, shown: true },
  { key: "contact", label: "Contact person", width: 160, shown: false },
  { key: "whatsapp", label: "WhatsApp", width: 135, shown: false },
  { key: "email", label: "Email", width: 220, shown: false },
  { key: "tan", label: "TAN", width: 120, shown: false },
  { key: "cin", label: "CIN / LLPIN", width: 205, shown: false },
  { key: "remarks", label: "Remarks", width: 220, shown: false },
  { key: "status", label: "Status", width: 105, shown: false },
  { key: "created", label: "Added on", width: 120, shown: false },
] as const;

export type ClientColumn = (typeof CLIENT_LIST_COLUMNS)[number]["key"];

export const CLIENT_COLUMN_SET: ColumnSet<ClientColumn> = { cookie: "client_columns", columns: CLIENT_LIST_COLUMNS };

// ---------- Sorting ----------

/** A column, or "-column" for the reverse order. */
export type ClientListSort = ClientColumn | `-${ClientColumn}`;
export const DEFAULT_CLIENT_SORT: ClientListSort = "name";

export function parseClientListSort(v: string): ClientListSort {
  return CLIENT_LIST_COLUMNS.some((c) => c.key === v.replace(/^-/, "")) ? (v as ClientListSort) : DEFAULT_CLIENT_SORT;
}
export const clientSortColumn = (s: ClientListSort) => s.replace(/^-/, "") as ClientColumn;
/** Clicking a heading sorts by it; clicking it again reverses the order. */
export const nextClientSort = (s: ClientListSort, column: ClientColumn): ClientListSort => (s === column ? `-${column}` : column);

/** What the two directions mean for a column, in plain words. */
export function clientSortText(s: ClientListSort): string {
  const words: Partial<Record<ClientColumn, [string, string]>> = {
    code: ["low to high", "high to low"],
    mobile: ["low to high", "high to low"],
    whatsapp: ["low to high", "high to low"],
    status: ["active first", "archived and inactive first"],
    created: ["oldest first", "newest first"],
  };
  const column = clientSortColumn(s);
  const label = CLIENT_LIST_COLUMNS.find((c) => c.key === column)!.label;
  return `${label}, ${(words[column] ?? ["A to Z", "Z to A"])[s.startsWith("-") ? 1 : 0]}`;
}

/** Columns the database can sort itself; the others are sorted in memory by sortClientList. */
export const CLIENT_DB_SORT: Partial<Record<ClientColumn, string>> = {
  name: "name",
  code: "client_code",
  type: "type",
  pan: "pan",
  mobile: "mobile",
  staff: "staff(name)",
  reviewer: "reviewer(name)",
  contact: "contact_person",
  whatsapp: "whatsapp_number",
  email: "email",
  tan: "tan",
  cin: "cin_llpin",
  remarks: "remarks",
  created: "created_at",
};

type Sortable = Pick<Client, "gstins" | "gstin_info" | "tags" | "active" | "is_deleted">;

function sortKey(c: Sortable, column: ClientColumn): string | number | null {
  switch (column) {
    case "gstin":
      return c.gstins.join(" ") || null;
    case "filing":
      return c.gstins.map((g) => c.gstin_info?.[g]?.scheme ?? "").filter(Boolean).join(" ") || null;
    case "tags":
      return c.tags?.join(", ").toLowerCase() || null;
    case "status":
      return c.is_deleted ? 2 : c.active ? 0 : 1;
    default:
      return null;
  }
}

/** Sorts by a column the database cannot sort; blanks last both ways, equal clients keep the order they came in (name). */
export function sortClientList<T extends Sortable>(clients: T[], sort: ClientListSort): T[] {
  const column = clientSortColumn(sort);
  const flip = sort.startsWith("-") ? -1 : 1;
  return clients
    .map((c) => ({ c, k: sortKey(c, column) }))
    .sort((a, b) => {
      if (a.k === null || b.k === null) return Number(a.k === null) - Number(b.k === null);
      return a.k < b.k ? -flip : a.k > b.k ? flip : 0;
    })
    .map((x) => x.c);
}
