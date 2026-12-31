// GST details per GSTIN: names, Monthly / QRMP / Composition, and the QRMP
// GSTR-3B due date that depends on the state. Pure functions, no imports, so
// the unit tests can run them directly. The database repeats the same rules
// (0023_composition_gst.sql: gst_scheme_fits; 0016_multi_gstin.sql: gst_due_shift).

export const GST_SCHEMES = ["monthly", "qrmp", "composition"] as const;
export type GstScheme = (typeof GST_SCHEMES)[number];
export const GST_SCHEME_LABELS: Record<GstScheme, string> = {
  monthly: "Monthly",
  qrmp: "QRMP (quarterly)",
  composition: "Composition",
};

/** Per GSTIN: a short name such as "Mumbai branch", and Monthly, QRMP or Composition. */
export type GstinDetail = { label?: string; scheme?: GstScheme };
export type GstinInfo = Record<string, GstinDetail>;

export const GSTIN_LABEL_MAX = 40;

/** State or UT from the first two digits of a GSTIN. */
export const GST_STATES: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
  "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
  "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura",
  "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh",
  "23": "Madhya Pradesh", "24": "Gujarat", "25": "Daman & Diu", "26": "Dadra & Nagar Haveli and Daman & Diu",
  "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu",
  "34": "Puducherry", "35": "Andaman & Nicobar", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
  "97": "Other territory",
};

export function gstState(gstin: string): string | null {
  return GST_STATES[gstin.slice(0, 2)] ?? null;
}

/**
 * States where QRMP GSTR-3B is due on the 24th; everywhere else it is the 22nd
 * (the calendar's date).
 */
const QRMP_24TH_STATES = new Set([
  "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11",
  "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "38",
]);

/** Days to add to the calendar date for this GSTIN (2 for QRMP GSTR-3B in a 24th state). */
export function gstDueShift(code: string | null | undefined, gstin: string | null | undefined): number {
  if ((code ?? "").toUpperCase() !== "GSTR3BQ" || !gstin) return 0;
  return QRMP_24TH_STATES.has(gstin.slice(0, 2)) ? 2 : 0;
}

const COMPOSITION_RETURNS = ["CMP08", "GSTR4"];
const REGULAR_RETURNS = ["GSTR1", "GSTR3B", "GSTR1Q", "GSTR3BQ", "PMT06", "GSTR9"];

/** CMP-08 and GSTR-4: only for GSTINs set to Composition. */
export function isCompositionReturn(code: string): boolean {
  return COMPOSITION_RETURNS.includes(code.toUpperCase());
}

/**
 * Is this return on the right side of the composition / regular line? CMP-08
 * and GSTR-4 need the GSTIN to be set to Composition (not set counts as
 * regular); GSTR-1, GSTR-3B, PMT-06 and GSTR-9 need it not to be.
 */
export function gstCompositionFits(code: string, scheme: GstScheme | undefined | null): boolean {
  if (isCompositionReturn(code)) return scheme === "composition";
  if (REGULAR_RETURNS.includes(code.toUpperCase())) return scheme !== "composition";
  return true;
}

/** Monthly returns go to monthly GSTINs, QRMP returns and PMT-06 to QRMP ones, CMP-08 and GSTR-4 to composition ones, the rest to all. */
export function gstSchemeFits(code: string, scheme: GstScheme | undefined | null): boolean {
  if (!gstCompositionFits(code, scheme)) return false;
  const c = code.toUpperCase();
  if (c === "GSTR1" || c === "GSTR3B") return scheme !== "qrmp";
  if (c === "GSTR1Q" || c === "GSTR3BQ" || c === "PMT06") return scheme !== "monthly";
  return true;
}

/**
 * The GSTINs a GST compliance applies to by default: those that fit. If none
 * fits, all of them, but never across the composition / regular line.
 */
export function defaultMappingGstins(code: string, gstins: string[], info: GstinInfo): string[] {
  const fit = gstins.filter((g) => gstSchemeFits(code, info[g]?.scheme));
  return fit.length ? fit : gstins.filter((g) => gstCompositionFits(code, info[g]?.scheme));
}

/**
 * How one GST return is shown on the client's Compliances tab: which GSTINs are
 * ticked, and a note when the return does not suit the client's GST filing.
 * Not mapped yet: only the GSTINs that fit are ticked; if none fits, nothing is
 * ticked and `notForClient` is true. Mapped: the saved GSTINs stay, with a note
 * if one does not fit, unless there is a last period (the client changed filing).
 */
export function gstMappingView(
  code: string,
  gstins: string[],
  info: GstinInfo,
  mapping: { active: boolean; end_period: string | null; gstins: string[] } | null | undefined,
): { ticked: string[]; notForClient: boolean; note: string | null } {
  const fit = gstins.filter((g) => gstSchemeFits(code, info[g]?.scheme));
  if (mapping?.active) {
    const ticked = mapping.gstins.length ? mapping.gstins : defaultMappingGstins(code, gstins, info);
    const wrong = !mapping.end_period && ticked.some((g) => !gstSchemeFits(code, info[g]?.scheme));
    return { ticked, notForClient: false, note: wrong ? gstSchemeNote(code) : null };
  }
  const notForClient = gstins.length > 0 && !fit.length;
  return { ticked: fit, notForClient, note: notForClient ? gstSchemeNote(code) : null };
}

/** Which GSTINs a return is for, in words ("only for GSTINs set to Monthly"). */
function gstSchemeNote(code: string): string {
  const c = code.toUpperCase();
  if (isCompositionReturn(c)) return "only for GSTINs set to Composition";
  if (c === "GSTR1" || c === "GSTR3B") return "only for GSTINs set to Monthly";
  if (c === "GSTR1Q" || c === "GSTR3BQ" || c === "PMT06") return "only for GSTINs set to QRMP";
  return "not for composition GSTINs";
}

/**
 * May this GST compliance be mapped to the client in bulk? No for a regular
 * return when every GSTIN is composition, and for CMP-08 / GSTR-4 when none is.
 */
export function gstFitsClient(code: string, gstins: string[], info: GstinInfo | null | undefined): boolean {
  if (!gstins.length) return !isCompositionReturn(code);
  return gstins.some((g) => gstCompositionFits(code, info?.[g]?.scheme));
}

/** "Mumbai branch" if the GSTIN has a name, else the GSTIN itself. */
export function gstinName(gstin: string, info: GstinInfo | null | undefined): string {
  return info?.[gstin]?.label?.trim() || gstin;
}

/** " – Mumbai branch" for a client with more than one GSTIN, else nothing (titles stay as before). */
export function gstinTitleSuffix(gstin: string | null | undefined, clientGstins: string[], info: GstinInfo | null | undefined): string {
  if (!gstin || clientGstins.length < 2) return "";
  return ` – ${gstinName(gstin, info)}`;
}

/** "GSTR-3B (monthly) of GSTIN 27ABCDE1234F1Z5" in client messages, when the client has more than one GSTIN. */
export function complianceForMessage(name: string | null, gstin: string | null | undefined, clientGstins: string[]): string | null {
  if (!name) return name;
  return gstin && clientGstins.length > 1 ? `${name} of GSTIN ${gstin}` : name;
}

/** Reads GSTIN details from a form or the database, keeping only known GSTINs and valid values. */
export function cleanGstinInfo(raw: unknown, gstins: string[]): GstinInfo {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      obj = {};
    }
  }
  const src = obj && typeof obj === "object" && !Array.isArray(obj) ? (obj as Record<string, unknown>) : {};
  const out: GstinInfo = {};
  for (const g of gstins) {
    const d = src[g];
    if (!d || typeof d !== "object") continue;
    const { label, scheme } = d as { label?: unknown; scheme?: unknown };
    const entry: GstinDetail = {};
    const l = typeof label === "string" ? label.trim().slice(0, GSTIN_LABEL_MAX) : "";
    if (l) entry.label = l;
    if ((GST_SCHEMES as readonly unknown[]).includes(scheme)) entry.scheme = scheme as GstScheme;
    if (entry.label || entry.scheme) out[g] = entry;
  }
  return out;
}
