// Client master: field list, labels and validation shared by the add/edit
// form, the Excel import and the Excel export. Pure functions, no imports, so
// the unit tests can run them directly (npm run test:unit).
import type { GstScheme, GstinInfo } from "@/lib/gst";
import type { Role } from "@/lib/roles";

export const CLIENT_TYPES = ["individual", "huf", "firm", "llp", "company", "trust", "aop"] as const;
export type ClientType = (typeof CLIENT_TYPES)[number];

export const CLIENT_TYPE_LABELS: Record<ClientType, string> = {
  individual: "Individual",
  huf: "HUF",
  firm: "Firm",
  llp: "LLP",
  company: "Company",
  trust: "Trust",
  aop: "AOP",
};

export type Client = {
  id: string;
  name: string;
  client_code: string | null;
  type: ClientType | null;
  pan: string | null;
  gstins: string[];
  gstin_info: GstinInfo;
  tan: string | null;
  cin_llpin: string | null;
  contact_person: string | null;
  mobile: string | null;
  whatsapp_number: string | null;
  email: string | null;
  group_name: string | null;
  default_staff_id: string | null;
  default_reviewer_id: string | null;
  remarks: string | null;
  tags: string[];
  active: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
};

/** The columns the app reads for a client. */
export const CLIENT_COLUMNS =
  "id, name, client_code, type, pan, gstins, gstin_info, tan, cin_llpin, contact_person, mobile, whatsapp_number, email, group_name, default_staff_id, default_reviewer_id, remarks, tags, active, is_deleted, created_at, updated_at";

/** What the form or an Excel row gives us: every field as text. */
export type ClientInput = {
  client_code?: string;
  name?: string;
  type?: string;
  pan?: string;
  gstins?: string;
  /** Form only: name and Monthly / QRMP / Composition per GSTIN, as JSON (see cleanGstinInfo in gst.ts). */
  gstin_info?: string;
  /** Excel only: short names, one per GSTIN in the same order, separated by commas. */
  gstin_names?: string;
  /** Excel only: Monthly, QRMP or Composition, one per GSTIN in the same order, separated by commas. */
  gstin_schemes?: string;
  tan?: string;
  cin_llpin?: string;
  contact_person?: string;
  mobile?: string;
  whatsapp_number?: string;
  email?: string;
  staff?: string; // a user id (form) or a staff name / email (Excel)
  /** Who checks this client's work: a user id (form) or a name / email (Excel). */
  reviewer?: string;
  remarks?: string;
  /** Tags, separated by commas (Excel) or new lines (form). */
  tags?: string;
  active?: string;
};

/** A checked client, ready to save. */
export type ClientRecord = {
  client_code: string | null;
  name: string;
  type: ClientType | null;
  pan: string | null;
  gstins: string[];
  gstin_info: GstinInfo;
  tan: string | null;
  cin_llpin: string | null;
  contact_person: string | null;
  mobile: string | null;
  whatsapp_number: string | null;
  email: string | null;
  default_staff_id: string | null;
  default_reviewer_id: string | null;
  remarks: string | null;
  tags: string[];
  active: boolean;
};

export type StaffRef = { id: string; name: string; email: string; role: Role };

export type CheckResult = {
  record: ClientRecord;
  errors: string[]; // the row cannot be saved
  warnings: string[]; // saved, but worth a look
};

// ---------- Excel columns ----------------------------------------------------
// The template, the import and the export all use these headings, so an
// exported file can be edited and imported again.

export const EXCEL_COLUMNS: { key: keyof ClientInput; header: string; width: number; note: string }[] = [
  { key: "client_code", header: "Client code", width: 12, note: "Optional. Left blank, the app gives the next number in your firm's format (e.g. SBS001, SBS002 ...)." },
  { key: "name", header: "Client name", width: 34, note: "Required." },
  { key: "type", header: "Type", width: 12, note: "Individual, HUF, Firm, LLP, Company, Trust or AOP. Left blank, the app reads it from the PAN." },
  { key: "pan", header: "PAN", width: 13, note: "10 characters, e.g. ABCPS1234K." },
  { key: "gstins", header: "GSTIN", width: 40, note: "15 characters. For more than one, separate with commas." },
  { key: "gstin_names", header: "GSTIN short names", width: 28, note: "Optional. One name per GSTIN, in the same order, separated by commas, e.g. Ahmedabad, Mumbai branch. Leave a gap for a GSTIN with no name: Ahmedabad, , Delhi." },
  { key: "gstin_schemes", header: "GST filing", width: 18, note: "Optional. Monthly, QRMP or Composition for each GSTIN, in the same order, separated by commas, e.g. Monthly, QRMP." },
  { key: "tan", header: "TAN", width: 13, note: "10 characters, e.g. AHMS12345B." },
  { key: "cin_llpin", header: "CIN / LLPIN", width: 24, note: "CIN (21 characters) for companies, LLPIN (e.g. AAB-1234) for LLPs." },
  { key: "contact_person", header: "Contact person", width: 22, note: "" },
  { key: "mobile", header: "Mobile", width: 14, note: "Indian number: 10 digits. Number from another country: start with + and the country code, e.g. +1 212 555 0123 for the US." },
  { key: "whatsapp_number", header: "WhatsApp number", width: 16, note: "Same as Mobile. Left blank, the mobile number is used." },
  { key: "email", header: "Email", width: 28, note: "" },
  { key: "staff", header: "Assigned staff", width: 20, note: "Pick from the list, or type the name or email of a user in the app." },
  { key: "reviewer", header: "Reviewer", width: 20, note: "Optional. Pick from the list, or type the name or email of the partner or manager who checks this client's work. New tasks of the client start with this reviewer." },
  { key: "remarks", header: "Remarks", width: 30, note: "" },
  { key: "tags", header: "Tags", width: 26, note: "Optional. Short labels to filter clients, e.g. ITR only, Family returns. For more than one, separate with commas." },
  { key: "active", header: "Active", width: 8, note: "Yes or No. Left blank means Yes." },
];

// Other headings people often use, so an export from another tool imports too.
const HEADER_ALIASES: Record<string, keyof ClientInput> = {
  code: "client_code",
  clientid: "client_code",
  clientno: "client_code",
  name: "name",
  client: "name",
  nameofclient: "name",
  clienttype: "type",
  status: "type",
  constitution: "type",
  pannumber: "pan",
  panno: "pan",
  gstins: "gstins",
  gstno: "gstins",
  gstnumber: "gstins",
  gstinnumber: "gstins",
  gstinnames: "gstin_names",
  gstinname: "gstin_names",
  gstinshortname: "gstin_names",
  branchname: "gstin_names",
  branches: "gstin_names",
  gstfiling: "gstin_schemes",
  gstscheme: "gstin_schemes",
  filingtype: "gstin_schemes",
  returntype: "gstin_schemes",
  qrmp: "gstin_schemes",
  tanno: "tan",
  cin: "cin_llpin",
  llpin: "cin_llpin",
  cinllpin: "cin_llpin",
  contact: "contact_person",
  contactname: "contact_person",
  mobileno: "mobile",
  mobilenumber: "mobile",
  phone: "mobile",
  whatsapp: "whatsapp_number",
  whatsappno: "whatsapp_number",
  emailid: "email",
  emailaddress: "email",
  staff: "staff",
  assignedto: "staff",
  defaultstaff: "staff",
  reviewedby: "reviewer",
  reviewername: "reviewer",
  defaultreviewer: "reviewer",
  checkedby: "reviewer",
  remark: "remarks",
  notes: "remarks",
  tag: "tags",
  labels: "tags",
  label: "tags",
  group: "tags",
  groupname: "tags",
  clientgroup: "tags",
};

function headerKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Which field an Excel heading belongs to, or null if we do not use it. */
export function matchHeader(text: string): keyof ClientInput | null {
  const k = headerKey(text);
  if (!k) return null;
  for (const c of EXCEL_COLUMNS) if (headerKey(c.header) === k) return c.key;
  return HEADER_ALIASES[k] ?? null;
}

// ---------- Format checks ----------------------------------------------------

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const TAN_RE = /^[A-Z]{4}[0-9]{5}[A-Z]$/;
const CIN_RE = /^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/;
const LLPIN_RE = /^[A-Z]{3}-[0-9]{4}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidPan(pan: string): boolean {
  return PAN_RE.test(pan);
}

/** GSTIN format plus its last-character check digit (catches most typing mistakes). */
export function isValidGstin(gstin: string): boolean {
  if (!GSTIN_RE.test(gstin)) return false;
  return gstinCheckChar(gstin.slice(0, 14)) === gstin[14];
}

const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = GST_CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(v / 36) + (v % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36];
}

// The 4th character of a PAN tells what kind of holder it is.
const PAN_HOLDER: Record<string, ClientType> = {
  P: "individual",
  H: "huf",
  F: "firm",
  E: "llp",
  C: "company",
  T: "trust",
  A: "aop",
};

const TYPE_ALIASES: Record<string, ClientType> = {
  individual: "individual",
  ind: "individual",
  proprietor: "individual",
  proprietorship: "individual",
  proprietary: "individual",
  huf: "huf",
  firm: "firm",
  partnership: "firm",
  partnershipfirm: "firm",
  llp: "llp",
  company: "company",
  co: "company",
  pvtltd: "company",
  privatelimited: "company",
  privatelimitedcompany: "company",
  ltd: "company",
  limited: "company",
  publiclimited: "company",
  publiclimitedcompany: "company",
  opc: "company",
  trust: "trust",
  society: "trust",
  aop: "aop",
  associationofpersons: "aop",
  associationofperson: "aop",
};

export function parseClientType(text: string): ClientType | null {
  return TYPE_ALIASES[text.toLowerCase().replace(/[^a-z]/g, "")] ?? null;
}

/** 10-digit Indian mobile, without +91 or a leading 0. Null if not a mobile number. */
export function normalizeMobile(text: string): string | null {
  let d = text.replace(/[\s\-().]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9][0-9]{9}$/.test(d) ? d : null;
}

/**
 * A client's number, Indian or foreign. Indian mobiles are kept as 10 digits,
 * all others as + and the country code (+17325550123). A foreign number needs
 * its + (or 00); only a US / Canada number may also come as 1 and 10 digits,
 * because no Indian number looks like that. Null if it is neither.
 */
export function normalizePhone(text: string): string | null {
  let d = text.replace(/[\s\-().]/g, "").replace(/^00/, "+");
  const indian = normalizeMobile(d);
  // Singapore (+65 and 8 digits) is as long as an Indian mobile; the + tells them apart.
  if (/^\+65[3689][0-9]{7}$/.test(d)) return d;
  if (indian) return indian;
  if (/^1[0-9]{10}$/.test(d)) d = `+${d}`;
  if (d.startsWith("+91")) return null; // an Indian number with a mistake in it
  if (d.startsWith("+1")) return /^\+1[2-9][0-9]{2}[2-9][0-9]{6}$/.test(d) ? d : null;
  return /^\+[2-9][0-9]{7,14}$/.test(d) ? d : null;
}

const PHONE_HELP = "should be a 10-digit Indian number, or start with + and the country code (e.g. +1 212 555 0123 for the US).";

function clean(v: string | undefined): string {
  return (v ?? "").replace(/\s+/g, " ").trim();
}
function upperNoSpace(v: string | undefined): string {
  return (v ?? "").replace(/\s+/g, "").toUpperCase();
}

/** The user a cell or form field names, by id, email or name. Adds an error when it is not clear who. */
function findUser(value: string | undefined, label: string, users: StaffRef[], errors: string[]): StaffRef | null {
  const text = clean(value);
  if (!text) return null;
  const s = text.toLowerCase();
  const exact = users.find((u) => u.id === text) ?? users.find((u) => u.email.toLowerCase() === s);
  if (exact) return exact;
  const byName = users.filter((u) => u.name.toLowerCase() === s);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) errors.push(`More than one user is called "${text}". Use their email instead.`);
  else errors.push(`${label} "${text}" is not a user in the app.`);
  return null;
}

/**
 * Checks one client (from the form or one Excel row) and turns it into a
 * record ready to save. Messages are written for the person reading them.
 */
export function checkClient(input: ClientInput, staffList: StaffRef[]): CheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const name = clean(input.name);
  if (!name) errors.push("Client name is missing.");

  const client_code = clean(input.client_code) || null;

  const pan = upperNoSpace(input.pan) || null;
  if (pan && !isValidPan(pan)) errors.push(`PAN "${pan}" is not valid. It should look like ABCPS1234K.`);

  const gstins: string[] = [];
  for (const raw of (input.gstins ?? "").split(/[,;/\n]+/)) {
    const g = upperNoSpace(raw);
    if (!g) continue;
    if (!GSTIN_RE.test(g)) errors.push(`GSTIN "${g}" is not valid. It should be 15 characters, like 24ABCPS1234K1ZS.`);
    else if (!isValidGstin(g)) errors.push(`GSTIN "${g}" has a wrong last character. Please check it for a typing mistake.`);
    else if (!gstins.includes(g)) gstins.push(g);
  }
  if (pan && isValidPan(pan)) {
    for (const g of gstins) {
      if (g.slice(2, 12) !== pan) warnings.push(`GSTIN ${g} does not contain the PAN ${pan}.`);
    }
  }

  // Short names and Monthly / QRMP / Composition, one per GSTIN in the same order (Excel).
  const gstin_info: GstinInfo = {};
  const listCells = (text: string | undefined) => {
    const parts = (text ?? "").split(/[,;\n]/).map((x) => x.trim());
    while (parts.length && !parts[parts.length - 1]) parts.pop();
    return parts;
  };
  const names = listCells(input.gstin_names);
  const schemes = listCells(input.gstin_schemes);
  if (names.length > gstins.length) errors.push(`There are ${names.length} GSTIN short names but ${gstins.length} GSTIN(s). Give one name per GSTIN, in the same order.`);
  if (schemes.length > gstins.length) errors.push(`There are ${schemes.length} GST filing entries but ${gstins.length} GSTIN(s). Give Monthly, QRMP or Composition per GSTIN, in the same order.`);
  gstins.forEach((g, i) => {
    const label = names[i] ?? "";
    const schemeText = (schemes[i] ?? "").toLowerCase().replace(/[^a-z]/g, "");
    if (label.length > 40) errors.push(`GSTIN short name "${label}" is longer than 40 characters.`);
    let scheme: GstScheme | undefined;
    if (["monthly", "month", "m"].includes(schemeText)) scheme = "monthly";
    else if (["qrmp", "quarterly", "quarter", "q"].includes(schemeText)) scheme = "qrmp";
    else if (["composition", "compositionscheme", "composite", "comp", "c"].includes(schemeText)) scheme = "composition";
    else if (schemeText) errors.push(`GST filing "${schemes[i]}" should be Monthly, QRMP or Composition.`);
    if (label || scheme) gstin_info[g] = { ...(label ? { label } : {}), ...(scheme ? { scheme } : {}) };
  });

  const typeText = clean(input.type);
  let type: ClientType | null = null;
  const panType = pan && isValidPan(pan) ? PAN_HOLDER[pan[3]] ?? null : null;
  if (typeText) {
    type = parseClientType(typeText);
    if (!type) errors.push(`Type "${typeText}" is not known. Use Individual, HUF, Firm, LLP, Company, Trust or AOP.`);
    else if (panType && panType !== type && !(type === "llp" && panType === "firm")) // LLP PANs carry F
      warnings.push(`Type is ${CLIENT_TYPE_LABELS[type]} but the PAN looks like a ${CLIENT_TYPE_LABELS[panType]}.`);
  } else if (panType) {
    type = panType;
  } else {
    warnings.push("Type is blank.");
  }

  const tan = upperNoSpace(input.tan) || null;
  if (tan && !TAN_RE.test(tan)) errors.push(`TAN "${tan}" is not valid. It should look like AHMS12345B.`);

  const cin_llpin = upperNoSpace(input.cin_llpin) || null;
  if (cin_llpin && !CIN_RE.test(cin_llpin) && !LLPIN_RE.test(cin_llpin))
    errors.push(`CIN / LLPIN "${cin_llpin}" is not valid. A CIN has 21 characters; an LLPIN looks like AAB-1234.`);

  const mobileText = clean(input.mobile);
  const mobile = mobileText ? normalizePhone(mobileText) : null;
  if (mobileText && !mobile) errors.push(`Mobile "${mobileText}" ${PHONE_HELP}`);

  const waText = clean(input.whatsapp_number);
  let whatsapp_number = waText ? normalizePhone(waText) : null;
  if (waText && !whatsapp_number) errors.push(`WhatsApp number "${waText}" ${PHONE_HELP}`);
  if (!waText) whatsapp_number = mobile;

  const email = clean(input.email).toLowerCase() || null;
  if (email && !EMAIL_RE.test(email)) errors.push(`Email "${email}" is not valid.`);

  const staffUser = findUser(input.staff, "Assigned staff", staffList, errors);
  const reviewer = findUser(input.reviewer, "Reviewer", staffList, errors);
  if (reviewer?.role === "staff")
    errors.push(`Reviewer "${reviewer.name}" has the Staff role. Choose a partner or manager.`);
  if (reviewer && reviewer.id === staffUser?.id)
    warnings.push(`${reviewer.name} is both the assigned staff and the reviewer.`);

  const { tags, errors: tagErrors } = parseTags(input.tags);
  errors.push(...tagErrors);

  const activeText = clean(input.active).toLowerCase();
  let active = true;
  if (["no", "n", "false", "0", "inactive"].includes(activeText)) active = false;
  else if (activeText && !["yes", "y", "true", "1", "active"].includes(activeText))
    errors.push(`Active should be Yes or No, not "${input.active}".`);

  return {
    record: {
      client_code,
      name,
      type,
      pan,
      gstins,
      gstin_info,
      tan,
      cin_llpin,
      contact_person: clean(input.contact_person) || null,
      mobile,
      whatsapp_number,
      email,
      default_staff_id: staffUser?.id ?? null,
      default_reviewer_id: reviewer?.id ?? null,
      remarks: (input.remarks ?? "").trim() || null,
      tags,
      active,
    },
    errors,
    warnings,
  };
}

// ---------- Tags -------------------------------------------------------------
// Short labels such as "ITR only" or "Family returns". The database tidies
// them the same way (clients_clean_tags in 0017_client_tags.sql).

export const TAG_MAX_LENGTH = 30;
export const TAG_MAX_COUNT = 10;

/** One tag tidied: no commas, braces or quotes, single spaces. "" if nothing is left. */
export function cleanTag(text: string): string {
  return text.replace(/[,;{}"\\]/g, " ").replace(/\s+/g, " ").trim();
}

/** Tags from text separated by commas, semicolons or new lines, without repeats (ignoring capitals). */
export function parseTags(text: string | undefined): { tags: string[]; errors: string[] } {
  const tags: string[] = [];
  const errors: string[] = [];
  for (const raw of (text ?? "").split(/[,;\n]+/)) {
    const t = cleanTag(raw);
    if (!t) continue;
    if (t.length > TAG_MAX_LENGTH) errors.push(`Tag "${t}" is longer than ${TAG_MAX_LENGTH} characters.`);
    else if (!tags.some((x) => x.toLowerCase() === t.toLowerCase())) tags.push(t);
  }
  if (tags.length > TAG_MAX_COUNT) errors.push(`A client can have at most ${TAG_MAX_COUNT} tags.`);
  return { tags, errors };
}

/**
 * Uses the spelling of a tag the firm already has when only the capitals
 * differ, so "itr only" joins "ITR only" instead of making a second tag.
 */
export function matchTagSpelling(tags: string[], existing: string[]): string[] {
  const known = new Map(existing.map((t) => [t.toLowerCase(), t]));
  return tags.map((t) => known.get(t.toLowerCase()) ?? t);
}

/** Tag filter value for "clients without any tag". The comma keeps it apart from real tags, which never hold one. */
export const NO_TAG = ",none";

// ---------- Sorting ----------------------------------------------------------

export const CLIENT_SORT_LABELS = {
  name: "Name (A to Z)",
  "-name": "Name (Z to A)",
  code: "Code (low to high)",
  "-code": "Code (high to low)",
} as const;
export type ClientSort = keyof typeof CLIENT_SORT_LABELS;

export function parseClientSort(text: string): ClientSort {
  return Object.hasOwn(CLIENT_SORT_LABELS, text) ? (text as ClientSort) : "name";
}

/** The order after clicking a heading: that column, or the reverse if it is already sorted by it. */
export function nextSort(current: ClientSort, column: "name" | "code"): ClientSort {
  return current === column ? `-${column}` : column;
}

const byText = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** A sorted copy. Clients without a code come last either way. */
export function sortClients<T extends { id: string; name: string; code: string | null }>(list: T[], sort: ClientSort): T[] {
  const dir = sort.startsWith("-") ? -1 : 1;
  const byName = (a: T, b: T) => byText.compare(a.name, b.name) || (a.id < b.id ? -1 : 1);
  return [...list].sort((a, b) => {
    if (sort === "name" || sort === "-name") return dir * byName(a, b);
    if (!a.code || !b.code) return a.code ? -1 : b.code ? 1 : byName(a, b);
    return dir * byText.compare(a.code, b.code) || byName(a, b);
  });
}

export type CodeFormat = { prefix: string; digits: number };
export const DEFAULT_CODE_FORMAT: CodeFormat = { prefix: "C", digits: 4 };

/** Example code for a format, e.g. SBS001. */
export function sampleCode(f: CodeFormat): string {
  return `${f.prefix}${"1".padStart(f.digits, "0")}`;
}

/**
 * Next free code in the firm's format (e.g. SBS042), after the highest
 * existing code with the same prefix. Codes with another prefix are ignored.
 */
export function nextClientCode(existing: (string | null)[], f: CodeFormat = DEFAULT_CODE_FORMAT): () => string {
  const escaped = f.prefix.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
  const re = new RegExp(`^${escaped}(\\d+)$`, "i");
  let max = 0;
  for (const c of existing) {
    const m = c && re.exec(c);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return () => `${f.prefix}${String(++max).padStart(f.digits, "0")}`;
}

/** Turns a database error about clients into a plain message. */
export function clientDbError(message: string): string {
  if (/clients_firm_code_uniq|duplicate key/.test(message)) return "Another client already has this client code.";
  if (/clients_pan_format/.test(message)) return "PAN is not valid.";
  if (/clients_gstin_format/.test(message)) return "A GSTIN is not valid.";
  if (/at most 10 tags/.test(message)) return `A client can have at most ${TAG_MAX_COUNT} tags.`;
  if (/row-level security/.test(message)) return "You are not allowed to change clients.";
  return message;
}
