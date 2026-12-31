// Client follow-ups (Phase 7): message templates, WhatsApp links.
// No imports, so the unit tests (tests/followups.test.mjs) can load it directly.

export const LANGUAGES = ["en", "gu"] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_LABELS: Record<Language, string> = { en: "English", gu: "Gujarati" };
export const isLanguage = (v: unknown): v is Language => v === "en" || v === "gu";

export const CHANNELS = ["whatsapp", "email", "call"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABELS: Record<Channel, string> = { whatsapp: "WhatsApp", email: "Email", call: "Call" };

export type Template = {
  id: string;
  name: string;
  language: Language;
  subject: string;
  body: string;
  active: boolean;
};

/** The fields a template can use, with what each one becomes (spec F4). */
export const TEMPLATE_FIELDS: { key: string; meaning: string }[] = [
  { key: "client_name", meaning: "Client name" },
  { key: "contact_person", meaning: "Contact person (or the client name if blank)" },
  { key: "compliance", meaning: "Compliance, e.g. GSTR-3B (monthly)" },
  { key: "period", meaning: "Period, e.g. Nov-2026" },
  { key: "gstin", meaning: "GSTIN of a GST task (blank for other work)" },
  { key: "due_date", meaning: "Due date, e.g. 20-12-2026" },
  { key: "documents", meaning: "Pending documents, one per line" },
  { key: "task_title", meaning: "Task title" },
  { key: "firm_name", meaning: "Your firm's name" },
];

export type MessageData = {
  client_name: string;
  contact_person?: string | null;
  compliance?: string | null;
  period?: string | null;
  gstin?: string | null;
  due_date?: string | null; // YYYY-MM-DD
  documents: string[]; // pending documents
  task_title?: string | null;
  firm_name?: string | null;
};

const NO_DOCS: Record<Language, string> = {
  en: "(all documents received, thank you)",
  gu: "(બધા દસ્તાવેજો મળી ગયા છે, આભાર)",
};

/** "2026-12-20" → "20-12-2026" (spec: dates shown as DD-MM-YYYY). */
export function ddmmyyyy(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
}

/** Numbered list of pending documents, one per line. */
export function documentsList(docs: string[], language: Language = "en"): string {
  const list = docs.map((d) => d.trim()).filter(Boolean);
  if (!list.length) return NO_DOCS[language];
  return list.map((d, i) => `${i + 1}. ${d}`).join("\n");
}

/**
 * Fills {client_name}, {period}, {documents}, {due_date} … in a template.
 * Unknown {fields} are left as they are so a typo is easy to spot.
 */
export function renderTemplate(text: string, data: MessageData, language: Language = "en"): string {
  const values: Record<string, string> = {
    client_name: data.client_name,
    contact_person: data.contact_person?.trim() || data.client_name,
    compliance: data.compliance ?? "",
    period: data.period ?? "",
    gstin: data.gstin ?? "",
    due_date: ddmmyyyy(data.due_date),
    documents: documentsList(data.documents, language),
    task_title: data.task_title ?? "",
    firm_name: data.firm_name ?? "",
  };
  return text.replace(/\{\s*([a-z_]+)\s*\}/gi, (all, key: string) => {
    const k = key.toLowerCase();
    return k in values ? values[k] : all;
  });
}

/** Fields used in a template that the app does not know, e.g. ["clientname"]. */
export function unknownFields(text: string): string[] {
  const known = new Set(TEMPLATE_FIELDS.map((f) => f.key));
  const out = new Set<string>();
  for (const m of text.matchAll(/\{\s*([a-z_]+)\s*\}/gi)) {
    if (!known.has(m[1].toLowerCase())) out.add(m[1]);
  }
  return [...out];
}

/**
 * The number wa.me needs: country code first, no +. A 10-digit Indian mobile
 * gets 91; a foreign number is saved with its + and country code (see
 * normalizePhone in clients.ts) and keeps its own. Null if not a valid number.
 */
export function whatsappNumber(text: string | null | undefined): string | null {
  if (!text) return null;
  let d = text.replace(/[\s\-().]/g, "");
  if (/^\+(?!91)[1-9][0-9]{7,14}$/.test(d)) return d.slice(1);
  if (d.startsWith("+")) d = d.slice(1);
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9][0-9]{9}$/.test(d) ? `91${d}` : null;
}

/** Click-to-chat link that opens WhatsApp with the message filled in (spec F2). */
export function whatsappUrl(number: string, message: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/** Simple email address check. */
export function isEmail(text: string | null | undefined): boolean {
  return !!text && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(text.trim());
}

/** Plain text → simple HTML email body (escaped, line breaks kept). */
export function textToHtml(text: string): string {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;white-space:pre-wrap">${esc.replace(/\n/g, "<br>")}</div>`;
}

/** Used when the firm has no templates yet (same text as the database's starting templates). */
export const FALLBACK_TEMPLATE: Template = {
  id: "",
  name: "Request documents (English)",
  language: "en",
  subject: "Documents needed for {compliance} – {period}",
  body:
    "Dear {client_name},\n\nFor your {compliance} for {period} (due on {due_date}), we still need the following:\n{documents}\n\nPlease send them at the earliest so we can file on time.\n\nThank you,\n{firm_name}",
  active: true,
};
