// Office holidays: the firm's own list (firm_holidays) plus every Sunday.
// They only mark days; no task or due date moves because of them.
// Dates are plain "YYYY-MM-DD" strings (India dates).

const DAY = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const at = (iso: string) => new Date(`${iso}T00:00:00Z`);

export const HOLIDAY_NAME_MAX = 60;
/** Longest stretch that can be added in one go. */
export const HOLIDAY_MAX_DAYS = 31;

export type Holiday = { id: string; day: string; name: string };

export function isDate(v: string): boolean {
  const d = at(v);
  return ISO.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export const isSunday = (iso: string) => at(iso).getUTCDay() === 0;

/** The holiday's name, "Sunday" for any other Sunday, or null for a working day. */
export function holidayOn(iso: string, names: Map<string, string>): string | null {
  return names.get(iso) ?? (isSunday(iso) ? "Sunday" : null);
}

/** "Tuesday" */
export function weekdayName(iso: string): string {
  return at(iso).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" });
}

/** Every day from the first to the last date (an empty last date means one day), or what is wrong. */
export function holidayDays(from: string, to: string): { days: string[] } | { error: string } {
  if (!isDate(from)) return { error: "Choose the date." };
  if (to && !isDate(to)) return { error: "The last date is not valid." };
  const n = to ? Math.round((at(to).getTime() - at(from).getTime()) / DAY) + 1 : 1;
  if (n < 1) return { error: "The last date is before the first date." };
  if (n > HOLIDAY_MAX_DAYS) return { error: `Add at most ${HOLIDAY_MAX_DAYS} days at a time.` };
  return { days: Array.from({ length: n }, (_, i) => new Date(at(from).getTime() + i * DAY).toISOString().slice(0, 10)) };
}
