"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession, can } from "@/lib/session";
import { checkClient, clientDbError, matchTagSpelling, nextClientCode, type ClientRecord } from "@/lib/clients";
import { readClientSheet } from "@/lib/excel";
import { firmCodeFormat, firmStaff, firmTags } from "../query";

export type ImportRow = {
  row: number; // row number in the Excel sheet
  name: string;
  code: string | null;
  pan: string | null;
  status: "new" | "exists" | "error";
  errors: string[];
  warnings: string[];
};

export type ImportState = {
  error?: string;
  fileSig?: string; // which file this preview is for
  rows?: ImportRow[];
  ignoredHeaders?: string[];
  added?: number;
};

const MAX_BYTES = 4 * 1024 * 1024;

/**
 * Reads the uploaded Excel file and checks every row. With intent "import" it
 * then saves the rows that are new and have no errors; otherwise it only
 * returns the row-by-row preview. Partners and managers only.
 */
export async function importClients(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const session = await getSession();
  if (!session || !can(session, "clients_edit")) return { error: "Your role is not allowed to import clients." };

  const file = formData.get("file");
  const fileSig = String(formData.get("fileSig") ?? "");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an Excel file first." };
  if (file.size > MAX_BYTES) return { error: "The file is larger than 4 MB. Remove extra sheets or pictures and try again." };

  const sheet = await readClientSheet(await file.arrayBuffer());
  if ("error" in sheet) return { error: sheet.error };
  if (sheet.rows.length === 0) return { error: "The file has headings but no client rows." };
  if (sheet.rows.length > 5000) return { error: "Please import at most 5,000 clients at a time." };

  const supabase = await createClient();
  const [allStaff, tagList] = await Promise.all([firmStaff(), firmTags()]);
  const staff = allStaff.filter((s) => s.active);
  // Tags already in use keep their spelling; new ones take the first spelling in the file.
  const knownTags = tagList.map((t) => t.tag);

  // Clients already in the app, to skip them instead of adding them twice.
  const existing: { client_code: string | null; name: string; pan: string | null }[] = [];
  const archivedCodes: (string | null)[] = []; // never given to a new client
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("clients")
      .select("client_code, name, pan, is_deleted")
      .order("id")
      .range(from, from + 999);
    if (error) return { error: `Could not read existing clients: ${error.message}` };
    for (const c of data ?? []) {
      if (c.is_deleted) archivedCodes.push(c.client_code);
      else existing.push(c);
    }
    if (!data || data.length < 1000) break;
  }
  const existingCodes = new Set(existing.filter((c) => c.client_code).map((c) => c.client_code!.toLowerCase()));
  const sameClientKey = (name: string, pan: string | null) => `${name.toLowerCase()}|${pan ?? ""}`;
  const existingKeys = new Set(existing.map((c) => sameClientKey(c.name, c.pan)));

  const rows: ImportRow[] = [];
  const records: (ClientRecord | null)[] = [];
  const codeSeenAt = new Map<string, number>();
  const keySeenAt = new Map<string, number>();

  for (const { rowNumber, input } of sheet.rows) {
    const { record, errors, warnings } = checkClient(input, staff);
    record.tags = matchTagSpelling(record.tags, knownTags);
    for (const t of record.tags) if (!knownTags.some((k) => k.toLowerCase() === t.toLowerCase())) knownTags.push(t);
    const code = record.client_code?.toLowerCase();
    let status: ImportRow["status"] = "new";

    if (code && codeSeenAt.has(code)) errors.push(`Client code ${record.client_code} is also on row ${codeSeenAt.get(code)}.`);
    const key = sameClientKey(record.name, record.pan);
    if (!code && record.name && keySeenAt.has(key)) errors.push(`Same client name and PAN as row ${keySeenAt.get(key)}.`);
    if (code) codeSeenAt.set(code, rowNumber);
    if (record.name) keySeenAt.set(key, rowNumber);

    if (errors.length) status = "error";
    else if (code ? existingCodes.has(code) : existingKeys.has(key)) status = "exists";

    rows.push({ row: rowNumber, name: record.name, code: record.client_code, pan: record.pan, status, errors, warnings });
    records.push(status === "new" ? record : null);
  }

  if (formData.get("intent") !== "import") {
    return { fileSig, rows, ignoredHeaders: sheet.ignoredHeaders };
  }

  // Save the new rows. Blank codes get the next free number.
  const nextCode = nextClientCode(
    [...existing.map((c) => c.client_code), ...archivedCodes, ...records.map((r) => r?.client_code ?? null)],
    await firmCodeFormat(),
  );
  const toInsert = records
    .filter((r): r is ClientRecord => r !== null)
    .map((r) => ({ ...r, client_code: r.client_code ?? nextCode(), firm_id: session.user.firm_id }));

  let added = 0;
  for (let i = 0; i < toInsert.length; i += 200) {
    const { error } = await supabase.from("clients").insert(toInsert.slice(i, i + 200));
    if (error) {
      revalidatePath("/clients");
      return {
        error: `Stopped after adding ${added} clients: ${clientDbError(error.message)} Check the file again to see what is left.`,
      };
    }
    added += Math.min(200, toInsert.length - i);
  }

  revalidatePath("/clients");
  return { added };
}
