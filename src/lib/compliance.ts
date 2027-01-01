// Compliance types, period labels and due-date rules (spec Section 5).
// Pure functions, no imports, so the unit tests can run them directly
// (npm run test:unit). Dates are plain "YYYY-MM-DD" strings (calendar dates).

export const CATEGORIES = ["GST", "TDS", "Income Tax", "ROC", "Audit", "Payroll", "Other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const FREQUENCIES = ["monthly", "quarterly", "half-yearly", "annual", "one-time"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  "half-yearly": "Half-yearly",
  annual: "Annual",
  "one-time": "One-time",
};

/** Annual items are labelled "FY 2026-27" or "AY 2027-28". */
export const ANNUAL_LABELS = ["FY", "AY"] as const;
export type AnnualLabel = (typeof ANNUAL_LABELS)[number];

export type ComplianceType = {
  id: string;
  code: string;
  name: string;
  category: Category;
  frequency: Frequency;
  default_due_rule: string | null;
  default_checklist: string[];
  annual_label: AnnualLabel;
  /** Filing a task of this type needs an acknowledgement number (returns, not payments). */
  requires_ack: boolean;
  is_deleted: boolean;
};

export const COMPLIANCE_TYPE_COLUMNS =
  "id, code, name, category, frequency, default_due_rule, default_checklist, annual_label, requires_ack, is_deleted";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// ---------- Dates ---------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Today's date in India, as "YYYY-MM-DD". */
export function todayIst(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

/** The year a financial year starts in: 2026 for any date from 01-04-2026 to 31-03-2027. */
export function fyStartYear(date: string): number {
  const [y, m] = date.split("-").map(Number);
  return m >= 4 ? y : y - 1;
}

const yy = (n: number) => pad(n % 100);
export const fyLabel = (startYear: number) => `FY ${startYear}-${yy(startYear + 1)}`;
export const ayLabel = (fyStart: number) => `AY ${fyStart + 1}-${yy(fyStart + 2)}`;

// ---------- Periods -------------------------------------------------------

export type Period = { label: string; start: string; end: string };

function period(label: string, y1: number, m1: number, y2: number, m2: number): Period {
  return { label, start: iso(y1, m1, 1), end: iso(y2, m2, daysIn(y2, m2)) };
}

/** Every period of a financial year for a frequency (none for one-time work). */
export function periodsForFy(frequency: Frequency, fy: number, annualLabel: AnnualLabel = "FY"): Period[] {
  const out: Period[] = [];
  if (frequency === "monthly") {
    for (let i = 0; i < 12; i++) {
      const m = ((3 + i) % 12) + 1;
      const y = m >= 4 ? fy : fy + 1;
      out.push(period(`${MONTHS[m - 1]}-${y}`, y, m, y, m));
    }
  } else if (frequency === "quarterly") {
    for (let q = 0; q < 4; q++) {
      const m1 = ((3 + q * 3) % 12) + 1;
      const y = m1 >= 4 ? fy : fy + 1;
      out.push(period(`Q${q + 1} ${fyLabel(fy)}`, y, m1, y, m1 + 2));
    }
  } else if (frequency === "half-yearly") {
    out.push(period(`H1 ${fyLabel(fy)}`, fy, 4, fy, 9));
    out.push(period(`H2 ${fyLabel(fy)}`, fy, 10, fy + 1, 3));
  } else if (frequency === "annual") {
    out.push(period(annualLabel === "AY" ? ayLabel(fy) : fyLabel(fy), fy, 4, fy + 1, 3));
  }
  return out;
}

export type PeriodKind = "monthly" | "quarterly" | "half-yearly" | "FY" | "AY";

/** Reads a label such as "Nov-2026", "Q3 FY 2026-27", "H1 FY 2026-27", "FY 2026-27" or "AY 2027-28". */
export function parsePeriodLabel(raw: string): (Period & { kind: PeriodKind }) | null {
  const label = raw.trim().replace(/\s+/g, " ");
  let m = /^([A-Za-z]{3})-(\d{4})$/.exec(label);
  if (m) {
    const idx = MONTHS.findIndex((x) => x.toLowerCase() === m![1].toLowerCase());
    if (idx < 0) return null;
    const y = Number(m[2]);
    return { ...period(`${MONTHS[idx]}-${y}`, y, idx + 1, y, idx + 1), kind: "monthly" };
  }
  const fyOk = (a: string, b: string) => yy(Number(a) + 1) === b;
  m = /^Q([1-4]) FY (\d{4})-(\d{2})$/i.exec(label);
  if (m && fyOk(m[2], m[3])) {
    const p = periodsForFy("quarterly", Number(m[2]))[Number(m[1]) - 1];
    return { ...p, kind: "quarterly" };
  }
  m = /^H([12]) FY (\d{4})-(\d{2})$/i.exec(label);
  if (m && fyOk(m[2], m[3])) {
    const p = periodsForFy("half-yearly", Number(m[2]))[Number(m[1]) - 1];
    return { ...p, kind: "half-yearly" };
  }
  m = /^FY (\d{4})-(\d{2})$/i.exec(label);
  if (m && fyOk(m[1], m[2])) return { ...periodsForFy("annual", Number(m[1]), "FY")[0], kind: "FY" };
  m = /^AY (\d{4})-(\d{2})$/i.exec(label);
  if (m && fyOk(m[1], m[2])) return { ...periodsForFy("annual", Number(m[1]) - 1, "AY")[0], kind: "AY" };
  return null;
}

/** The kind of label a compliance type uses. */
export function periodKindFor(frequency: Frequency, annualLabel: AnnualLabel): PeriodKind | null {
  if (frequency === "one-time") return null;
  if (frequency === "annual") return annualLabel;
  return frequency;
}

// ---------- Due-date rules ------------------------------------------------
// Stored in compliance_types.default_due_rule as short text, for example:
//   "M+1:20"                      20th of the month after the period ends
//   "M+1:7; Mar=M+1:30"           7th of next month, but 30th April for March
//   "M+1:25; skip=quarter-end"    no due date for Mar, Jun, Sep, Dec periods
// A day of 31 means the last day of that month.

export type DueRule = {
  months: number; // months after the month the period ends in (0 = same month)
  day: number; // 1 to 31
  exception?: { month: number; months: number; day: number }; // for periods ending in that month (1-12)
  skipQuarterEnd?: boolean;
};

export function parseRule(text: string | null | undefined): DueRule | null {
  if (!text?.trim()) return null;
  const parts = text.split(";").map((s) => s.trim()).filter(Boolean);
  const base = /^M\+(\d{1,2}):(\d{1,2})$/i.exec(parts[0] ?? "");
  if (!base) return null;
  const rule: DueRule = { months: Number(base[1]), day: Number(base[2]) };
  for (const p of parts.slice(1)) {
    const exc = /^([A-Za-z]{3})=M\+(\d{1,2}):(\d{1,2})$/.exec(p);
    if (exc) {
      const month = MONTHS.findIndex((x) => x.toLowerCase() === exc[1].toLowerCase()) + 1;
      if (!month) return null;
      rule.exception = { month, months: Number(exc[2]), day: Number(exc[3]) };
    } else if (/^skip=quarter-end$/i.test(p)) {
      rule.skipQuarterEnd = true;
    } else return null;
  }
  const ok = (months: number, day: number) => months <= 24 && day >= 1 && day <= 31;
  if (!ok(rule.months, rule.day) || (rule.exception && !ok(rule.exception.months, rule.exception.day))) return null;
  return rule;
}

export function formatRule(rule: DueRule): string {
  let s = `M+${rule.months}:${rule.day}`;
  if (rule.exception) s += `; ${MONTHS[rule.exception.month - 1]}=M+${rule.exception.months}:${rule.exception.day}`;
  if (rule.skipQuarterEnd) s += "; skip=quarter-end";
  return s;
}

const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
};

function describePart(months: number, day: number): string {
  const d = day === 31 ? "Last day" : ordinal(day);
  if (months === 0) return `${d} of the month the period ends`;
  if (months === 1) return `${d} of the month after the period ends`;
  return `${d} of the ${ordinal(months)} month after the period ends`;
}

/** Plain-English meaning of a rule, e.g. "20th of the month after the period ends". */
export function describeRule(text: string | null | undefined): string {
  const rule = parseRule(text);
  if (!rule) return text?.trim() ? "Not understood" : "Set manually";
  let s = describePart(rule.months, rule.day);
  if (rule.exception) {
    s += `; for the period ending ${MONTH_NAMES[rule.exception.month - 1]}: ${describePart(rule.exception.months, rule.exception.day).toLowerCase()}`;
  }
  if (rule.skipQuarterEnd) s += "; none for periods ending March, June, September, December";
  return s;
}

/** The due date for a period that ends on periodEnd, or null if the rule skips it. */
export function dueDateFor(rule: DueRule, periodEnd: string): string | null {
  const [y, m] = periodEnd.split("-").map(Number);
  if (rule.skipQuarterEnd && m % 3 === 0) return null;
  const use = rule.exception && rule.exception.month === m ? rule.exception : rule;
  const total = y * 12 + (m - 1) + use.months;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  return iso(ty, tm, Math.min(use.day, daysIn(ty, tm)));
}

export type CalendarRow = { period_label: string; period_start: string; period_end: string; due_date: string };

/** The default due dates of one compliance type for one financial year. */
export function calendarForFy(
  type: Pick<ComplianceType, "frequency" | "default_due_rule" | "annual_label">,
  fy: number,
): CalendarRow[] {
  const rule = parseRule(type.default_due_rule);
  if (!rule) return [];
  const rows: CalendarRow[] = [];
  for (const p of periodsForFy(type.frequency, fy, type.annual_label)) {
    const due = dueDateFor(rule, p.end);
    if (due) rows.push({ period_label: p.label, period_start: p.start, period_end: p.end, due_date: due });
  }
  return rows;
}

/** The financial years the calendar fills by default: last, this and next. */
export function defaultFillYears(today: string = todayIst()): number[] {
  const fy = fyStartYear(today);
  return [fy - 1, fy, fy + 1];
}

// ---------- Mapping (client compliances) -------------------------------------

/** Period labels to choose from for start / end period. */
export function periodOptions(
  type: Pick<ComplianceType, "frequency" | "annual_label">,
  today: string = todayIst(),
): string[] {
  const fy = fyStartYear(today);
  const out: string[] = [];
  for (let y = fy - 2; y <= fy + 2; y++) out.push(...periodsForFy(type.frequency, y, type.annual_label).map((p) => p.label));
  return out;
}

/**
 * Where a new mapping should start: the first period whose due date is today
 * or later (so a GSTR-3B mapping made on 05-12-2026 starts at Nov-2026).
 * extended = periods of this compliance that the calendar shows as extended to
 * today or later (openExtensions()); they are still to be filed, so they count.
 */
export function defaultStartPeriod(
  type: Pick<ComplianceType, "frequency" | "default_due_rule" | "annual_label">,
  today: string = todayIst(),
  extended?: ReadonlySet<string>,
): string {
  const fy = fyStartYear(today);
  const rule = parseRule(type.default_due_rule);
  const periods = [fy - 1, fy, fy + 1].flatMap((y) => periodsForFy(type.frequency, y, type.annual_label));
  if (rule) {
    for (const p of periods) {
      const due = dueDateFor(rule, p.end);
      if ((due && due >= today) || extended?.has(p.label)) return p.label;
    }
  }
  return periods.find((p) => p.start <= today && today <= p.end)?.label ?? periods[0]?.label ?? "";
}

/** Checks start / end periods for a mapping. Returns an error message, or null. */
export function checkMappingPeriods(
  type: Pick<ComplianceType, "frequency" | "annual_label" | "name">,
  start: string,
  end: string,
): string | null {
  const kind = periodKindFor(type.frequency, type.annual_label);
  if (!kind) return `${type.name} is one-time work and cannot be mapped.`;
  const s = parsePeriodLabel(start);
  if (!s || s.kind !== kind) return `${type.name}: start period "${start}" is not a valid ${kind} period.`;
  if (!end) return null;
  const e = parsePeriodLabel(end);
  if (!e || e.kind !== kind) return `${type.name}: end period "${end}" is not a valid ${kind} period.`;
  if (e.start < s.start) return `${type.name}: end period is before the start period.`;
  return null;
}

// ---------- Compliance type form ------------------------------------------

export type TypeInput = {
  code?: string;
  name?: string;
  category?: string;
  frequency?: string;
  annual_label?: string;
  rule_day?: string;
  rule_months?: string;
  exc_month?: string; // "" or 1-12
  exc_day?: string;
  exc_months?: string;
  skip_quarter_end?: string; // "on" or ""
  checklist?: string; // one document per line
  steps?: string; // work steps as JSON (parseSteps in steps.ts); saved in compliance_steps
  requires_ack?: string; // "on" or ""
};

export function typeToInput(t: ComplianceType): TypeInput {
  const r = parseRule(t.default_due_rule);
  return {
    code: t.code,
    name: t.name,
    category: t.category,
    frequency: t.frequency,
    annual_label: t.annual_label,
    rule_day: r ? String(r.day) : "",
    rule_months: r ? String(r.months) : "1",
    exc_month: r?.exception ? String(r.exception.month) : "",
    exc_day: r?.exception ? String(r.exception.day) : "",
    exc_months: r?.exception ? String(r.exception.months) : "",
    skip_quarter_end: r?.skipQuarterEnd ? "on" : "",
    checklist: t.default_checklist.join("\n"),
    requires_ack: t.requires_ack ? "on" : "",
  };
}

const whole = (s: string | undefined, min: number, max: number) => {
  const t = (s ?? "").trim();
  if (!/^\d{1,2}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
};

/** Checks the compliance type form. Returns the database record or errors. */
export function checkTypeInput(v: TypeInput): {
  record: Omit<ComplianceType, "id" | "is_deleted">;
  errors: string[];
} {
  const errors: string[] = [];
  const code = (v.code ?? "").trim().toUpperCase();
  const name = (v.name ?? "").trim();
  const category = (v.category ?? "") as Category;
  const frequency = (v.frequency ?? "") as Frequency;
  if (!/^[A-Z0-9_-]{2,20}$/.test(code)) errors.push("Code: 2 to 20 capital letters or numbers, no spaces (for example GSTR3B).");
  if (!name) errors.push("Name is required.");
  if (!CATEGORIES.includes(category)) errors.push("Choose a category.");
  if (!FREQUENCIES.includes(frequency)) errors.push("Choose a frequency.");

  let rule: string | null = null;
  if (frequency !== "one-time" && (v.rule_day ?? "").trim()) {
    const day = whole(v.rule_day, 1, 31);
    const months = whole(v.rule_months, 0, 24);
    if (day === null) errors.push("Due day must be a number from 1 to 31.");
    if (months === null) errors.push("Months after the period ends must be a number from 0 to 24.");
    const r: DueRule = { day: day ?? 1, months: months ?? 0 };
    if ((v.exc_month ?? "").trim()) {
      const month = whole(v.exc_month, 1, 12);
      const ed = whole(v.exc_day, 1, 31);
      const em = whole(v.exc_months, 0, 24);
      if (month === null || ed === null || em === null)
        errors.push("Different date for one period: fill in the month, the day (1 to 31) and the months after (0 to 24).");
      else r.exception = { month, day: ed, months: em };
    }
    if (v.skip_quarter_end === "on") r.skipQuarterEnd = true;
    rule = formatRule(r);
  }

  const checklist = [
    ...new Set(
      (v.checklist ?? "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  return {
    record: {
      code,
      name,
      category,
      frequency,
      annual_label: v.annual_label === "AY" ? "AY" : "FY",
      default_due_rule: rule,
      default_checklist: checklist,
      requires_ack: v.requires_ack === "on",
    },
    errors,
  };
}
