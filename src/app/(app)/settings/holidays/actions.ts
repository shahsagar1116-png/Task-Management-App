"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { can, getSession } from "@/lib/session";
import { formatDate } from "@/lib/format";
import { HOLIDAY_NAME_MAX, holidayDays, isDate } from "@/lib/holidays";

export type HolidayState = { error?: string; ok?: string; n?: number };

const UUID = /^[0-9a-f-]{36}$/i;
const NOT_ALLOWED = "Your role is not allowed to change holidays.";
const NOT_FOUND = "This holiday could not be found.";

function refresh() {
  revalidatePath("/settings/holidays");
  revalidatePath("/calendar");
}

function dbMessage(message: string) {
  if (/firm_holidays_firm_day_uniq|duplicate/i.test(message)) return "This date is already in the list.";
  if (/row-level security/i.test(message)) return NOT_ALLOWED;
  return message;
}

function readName(fd: FormData): { name: string } | { error: string } {
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { error: "Type the holiday's name." };
  if (name.length > HOLIDAY_NAME_MAX) return { error: `The name can be at most ${HOLIDAY_NAME_MAX} characters.` };
  return { name };
}

async function allowed() {
  const session = await getSession();
  return !!session && can(session, "compliance_setup");
}

/** Add one day, or every day from the first to the last date. */
export async function addHoliday(prev: HolidayState, fd: FormData): Promise<HolidayState> {
  const n = (prev.n ?? 0) + 1;
  if (!(await allowed())) return { error: NOT_ALLOWED, n };
  const name = readName(fd);
  if ("error" in name) return { error: name.error, n };
  const range = holidayDays(String(fd.get("from") ?? ""), String(fd.get("to") ?? ""));
  if ("error" in range) return { error: range.error, n };

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("firm_holidays")
    .select("day")
    .eq("is_deleted", false)
    .in("day", range.days);
  if (readError) return { error: dbMessage(readError.message), n };
  const have = new Set((existing ?? []).map((r) => r.day as string));
  const fresh = range.days.filter((d) => !have.has(d));
  if (!fresh.length) return { error: range.days.length === 1 ? "This date is already in the list." : "These dates are already in the list.", n };

  const { error } = await supabase.from("firm_holidays").insert(fresh.map((day) => ({ day, name: name.name })));
  if (error) return { error: dbMessage(error.message), n };
  refresh();
  const skipped = range.days.length - fresh.length;
  const what = fresh.length === 1 ? formatDate(fresh[0]) : `${fresh.length} days`;
  return { ok: `Added ${name.name} (${what})${skipped ? `. ${skipped} already in the list` : ""}.`, n };
}

export async function editHoliday(prev: HolidayState, fd: FormData): Promise<HolidayState> {
  const n = (prev.n ?? 0) + 1;
  if (!(await allowed())) return { error: NOT_ALLOWED, n };
  const id = String(fd.get("id") ?? "");
  const day = String(fd.get("day") ?? "");
  const name = readName(fd);
  if (!UUID.test(id)) return { error: NOT_FOUND, n };
  if (!isDate(day)) return { error: "Choose the date.", n };
  if ("error" in name) return { error: name.error, n };
  return change(id, { day, name: name.name }, n);
}

export async function removeHoliday(prev: HolidayState, fd: FormData): Promise<HolidayState> {
  const n = (prev.n ?? 0) + 1;
  if (!(await allowed())) return { error: NOT_ALLOWED, n };
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return { error: NOT_FOUND, n };
  return change(id, { is_deleted: true }, n);
}

async function change(id: string, values: Record<string, unknown>, n: number): Promise<HolidayState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("firm_holidays").update(values).eq("id", id).eq("is_deleted", false).select("id");
  if (error) return { error: dbMessage(error.message), n };
  if (!data?.length) return { error: NOT_FOUND, n };
  refresh();
  return { ok: "Saved.", n };
}
