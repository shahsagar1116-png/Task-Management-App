// The 8 AM emails (spec N1, N2): what each person's email says.
// No runtime imports, so the unit tests (tests/morning.test.mjs) can load it.
// Sending lives in src/lib/morning-send.ts.

/** What morning_digest() (0011_phase8_notifications.sql) returns for one firm. */
export type Digest = {
  today: string;
  counts: {
    overdue: number;
    due_this_week: number;
    waiting_on_client: number;
    ready_for_review: number;
    completed_this_month: number;
    follow_ups_today: number;
  };
  tasks: DigestTask[];
  users: DigestUser[];
};
export type DigestTask = {
  id: string;
  title: string;
  status: string;
  due_date: string;
  assigned_to: string | null;
  client_name: string | null;
  next_follow_up_on: string | null;
};
export type DigestUser = { id: string; name: string; email: string; role: "partner" | "manager" | "staff" };
export type MorningEmail = {
  userId: string;
  kind: "staff" | "partner";
  to: string;
  subject: string;
  /** Plain-text version (shown by mail apps that don't show HTML). */
  text: string;
  /** The designed version most mail apps show. */
  html: string;
};

const STATUS: Record<string, string> = {
  not_started: "Not started",
  waiting_on_client: "Waiting on client",
  in_progress: "In progress",
  ready_for_review: "Ready for review",
};

function ddmmyyyy(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}

function plusDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function taskLine(t: DigestTask, today: string, assignee?: string): string {
  const late = daysBetween(t.due_date, today);
  const when =
    late > 0 ? `${late} day${late === 1 ? "" : "s"} overdue` : late === 0 ? "due today" : `due ${ddmmyyyy(t.due_date)}`;
  const who = assignee ? ` · ${assignee}` : "";
  const client = t.client_name ? `${t.client_name} – ` : "";
  return `• ${client}${t.title} (${when}, ${STATUS[t.status] ?? t.status}${who})`;
}

// ---------------------------------------------------------------------------
// The designed (HTML) version. Mail apps ignore <style> blocks and modern CSS,
// so this is plain tables with inline styles, at most 600px wide, and reads
// well on a phone (Gmail app) as well as Outlook and Gmail on the desktop.

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
/** The firm's brand colours, same as src/app/globals.css. */
const C = {
  page: "#f3f6f8",
  card: "#ffffff",
  border: "#e2e9ec",
  text: "#111827",
  sub: "#4b5563",
  muted: "#6b7280",
  primary: "#0a4d5f",
};
/** Colours per tone: soft background, strong text/accent. */
const TONE = {
  red: { bg: "#fff1f2", fg: "#e11d48" },
  amber: { bg: "#fffbeb", fg: "#b45309" },
  indigo: { bg: "#edf6f8", fg: "#0a4d5f" },
  violet: { bg: "#f5f3ff", fg: "#6d28d9" },
  sky: { bg: "#f0f9ff", fg: "#0369a1" },
  green: { bg: "#ecfdf5", fg: "#047857" },
  slate: { bg: "#f1f5f9", fg: "#334155" },
} as const;
type Tone = keyof typeof TONE;
const STATUS_TONE: Record<string, Tone> = {
  not_started: "slate",
  waiting_on_client: "violet",
  in_progress: "sky",
  ready_for_review: "amber",
};
/** Most task cards in one email; the rest are a link to the app. */
const MAX_CARDS = 40;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function weekday(iso: string): string {
  return WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function byDueThenClient(a: DigestTask, b: DigestTask): number {
  return a.due_date.localeCompare(b.due_date) || (a.client_name ?? "").localeCompare(b.client_name ?? "") || a.title.localeCompare(b.title);
}

function pill(label: string, tone: Tone): string {
  const t = TONE[tone];
  return `<span style="display:inline-block;padding:2px 9px;border-radius:999px;background:${t.bg};color:${t.fg};font-size:12px;font-weight:600;line-height:18px;white-space:nowrap">${esc(label)}</span>`;
}

function button(href: string, label: string): string {
  return `<a href="${esc(href)}" style="display:inline-block;background:${C.primary};color:#ffffff;font-family:${FONT};font-size:15px;font-weight:600;line-height:20px;padding:12px 26px;border-radius:8px;text-decoration:none">${esc(label)}</a>`;
}

/** A row of number tiles (3 per row). Each tile opens the matching list in the app. */
function tiles(items: { value: number; label: string; tone: Tone; href: string }[]): string {
  const rows: string[] = [];
  for (let i = 0; i < items.length; i += 3) {
    const cells = items.slice(i, i + 3).map((it) => {
      const t = TONE[it.tone];
      return `<td width="33.33%" valign="top" bgcolor="${t.bg}" style="background:${t.bg};border-radius:10px;padding:12px 6px;text-align:center">
<a href="${esc(it.href)}" style="display:block;text-decoration:none">
<div style="font-family:${FONT};font-size:26px;line-height:30px;font-weight:700;color:${t.fg}">${it.value}</div>
<div style="font-family:${FONT};font-size:12px;line-height:16px;color:${C.sub};padding-top:2px">${esc(it.label)}</div>
</a></td>`;
    });
    while (cells.length < 3) cells.push(`<td width="33.33%"></td>`);
    if (rows.length) rows.push(`<tr><td colspan="3" style="height:8px;line-height:8px;font-size:0">&nbsp;</td></tr>`);
    rows.push(`<tr>${cells.join("")}</tr>`);
  }
  return `<tr><td style="padding:16px 16px 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;border-spacing:8px 0">${rows.join("")}</table></td></tr>`;
}

function heading(label: string, count: number, tone: Tone, note?: string): string {
  const t = TONE[tone];
  return `<tr><td style="padding:22px 24px 10px;font-family:${FONT}">
<span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:${t.fg};vertical-align:middle"></span>
<span style="font-size:13px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${C.text};vertical-align:middle;padding-left:6px">${esc(label)}</span>
<span style="font-size:13px;font-weight:600;color:${t.fg};vertical-align:middle;padding-left:4px">${count}</span>
${note ? `<span style="font-size:12px;color:${C.muted};vertical-align:middle;padding-left:6px">${esc(note)}</span>` : ""}
</td></tr>`;
}

/** One task as a card: client in bold, task below, status (and person), and an optional pill on the right. */
function card(t: DigestTask, appUrl: string, accent: Tone, opts: { right?: string; assignee?: string } = {}): string {
  const href = `${appUrl}/tasks/${encodeURIComponent(t.id)}`;
  const status = pill(STATUS[t.status] ?? t.status, STATUS_TONE[t.status] ?? "slate");
  const who = opts.assignee
    ? `<span style="font-size:12px;color:${C.muted};padding-left:6px">${esc(opts.assignee)}</span>`
    : "";
  const top = t.client_name ?? t.title;
  const sub = t.client_name ? t.title : "";
  return `<tr><td style="padding:0 24px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${C.border};border-left:4px solid ${TONE[accent].fg};border-radius:8px;background:${C.card}">
<tr>
<td valign="top" style="padding:10px 12px;font-family:${FONT}">
<a href="${esc(href)}" style="text-decoration:none;color:${C.text};font-size:15px;font-weight:600;line-height:20px">${esc(top)}</a>
${sub ? `<div style="font-size:13px;line-height:18px;color:${C.sub};padding-top:2px">${esc(sub)}</div>` : ""}
<div style="padding-top:6px">${status}${who}</div>
</td>
${opts.right ? `<td valign="top" align="right" style="padding:10px 12px 10px 0;font-family:${FONT};white-space:nowrap">${opts.right}</td>` : ""}
</tr></table>
</td></tr>`;
}

/** Cards for a list, stopping at `room` cards. Returns the rows and how many were left out. */
function cards(list: DigestTask[], room: number, make: (t: DigestTask) => string): { html: string; shown: number } {
  const shown = Math.max(0, Math.min(list.length, room));
  return { html: list.slice(0, shown).map(make).join(""), shown };
}

function lateLabel(t: DigestTask, today: string): string {
  const late = daysBetween(t.due_date, today);
  return `${late} day${late === 1 ? "" : "s"} late`;
}

function lateBlock(t: DigestTask, today: string): string {
  return `${pill(lateLabel(t, today), "red")}<div style="font-size:11px;color:${C.muted};padding-top:4px">Due ${ddmmyyyy(t.due_date)}</div>`;
}

function banner(text: string, tone: Tone): string {
  const t = TONE[tone];
  return `<tr><td style="padding:16px 24px 0"><div style="background:${t.bg};color:${t.fg};border-radius:8px;padding:10px 14px;font-family:${FONT};font-size:14px;font-weight:600;line-height:20px">${esc(text)}</div></td></tr>`;
}

function moreLink(hidden: number, href: string): string {
  if (hidden <= 0) return "";
  return `<tr><td style="padding:4px 24px 0;font-family:${FONT};font-size:13px"><a href="${esc(href)}" style="color:${C.primary};text-decoration:none;font-weight:600">and ${hidden} more in the app &rsaquo;</a></td></tr>`;
}

function layout(o: { preheader: string; greeting: string; intro: string; today: string; firmName: string; body: string; cta: string }): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${esc(o.greeting)}</title></head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page}"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:${C.card};border:1px solid ${C.border};border-radius:14px;overflow:hidden">
<tr><td bgcolor="${C.primary}" style="background:${C.primary};background-image:linear-gradient(135deg,#0a4d5f,#073a48);padding:22px 24px;border-bottom:4px solid #73c344;font-family:${FONT}">
<div style="font-size:12px;line-height:16px;letter-spacing:0.06em;text-transform:uppercase;color:#8fd366;font-weight:600">${esc(o.firmName)}</div>
<div style="font-size:22px;line-height:28px;color:#ffffff;font-weight:700;padding-top:6px">${esc(o.greeting)}</div>
<div style="font-size:14px;line-height:20px;color:#d5e9ee;padding-top:2px">${weekday(o.today)}, ${ddmmyyyy(o.today)}</div>
</td></tr>
<tr><td style="padding:18px 24px 0;font-family:${FONT};font-size:15px;line-height:22px;color:${C.sub}">${o.intro}</td></tr>
${o.body}
<tr><td align="center" style="padding:26px 24px 28px">${o.cta}</td></tr>
<tr><td style="border-top:1px solid ${C.border};padding:14px 24px;font-family:${FONT};font-size:12px;line-height:18px;color:${C.muted};text-align:center">
Sent every morning by the ${esc(o.firmName)} task app. Tap any task to open it.
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function staffHtml(d: Digest, user: DigestUser, overdue: DigestTask[], soon: DigestTask[], appUrl: string, firmName: string): string {
  const todayList = soon.filter((t) => t.due_date === d.today).sort(byDueThenClient);
  const later = soon.filter((t) => t.due_date > d.today).sort(byDueThenClient);
  const late = [...overdue].sort(byDueThenClient);
  const b = (n: number) => `<b style="color:${C.text}">${n}</b>`;
  const intro =
    `You have ${b(late.length)} overdue, ${b(todayList.length)} due today and ${b(later.length)} more due in the next 7 days.` +
    (late.length ? " Please start with the overdue ones." : "");
  let body = tiles([
    { value: late.length, label: "Overdue", tone: late.length ? "red" : "green", href: `${appUrl}/tasks?due=overdue` },
    { value: todayList.length, label: "Due today", tone: "amber", href: `${appUrl}/tasks?due=week` },
    { value: later.length, label: "Next 7 days", tone: "indigo", href: `${appUrl}/tasks?due=week` },
  ]);
  if (!late.length) body += banner("Nothing overdue. Great work!", "green");
  let room = MAX_CARDS;
  if (late.length) {
    const r = cards(late, room, (t) => card(t, appUrl, "red", { right: lateBlock(t, d.today) }));
    room -= r.shown;
    body += heading("Overdue", late.length, "red") + r.html;
  }
  if (todayList.length && room > 0) {
    const r = cards(todayList, room, (t) => card(t, appUrl, "amber", { right: pill("Today", "amber") }));
    room -= r.shown;
    body += heading("Due today", todayList.length, "amber") + r.html;
  }
  // Later tasks grouped by date, so the date is said once.
  const dates = [...new Set(later.map((t) => t.due_date))];
  for (const date of dates) {
    if (room <= 0) break;
    const group = later.filter((t) => t.due_date === date);
    const n = daysBetween(d.today, date);
    const label = n === 1 ? "Tomorrow" : weekday(date);
    const r = cards(group, room, (t) => card(t, appUrl, "indigo"));
    room -= r.shown;
    body += heading(label, group.length, "indigo", ddmmyyyy(date)) + r.html;
  }
  body += moreLink(late.length + soon.length - (MAX_CARDS - Math.max(room, 0)), `${appUrl}/tasks`);
  return layout({
    preheader: `${late.length} overdue, ${todayList.length} due today, ${later.length} in the next 7 days`,
    greeting: `Good morning, ${user.name}`,
    intro,
    today: d.today,
    firmName,
    body,
    cta: button(`${appUrl}/tasks`, "Open my tasks"),
  });
}

function partnerHtml(
  d: Digest,
  user: DigestUser,
  overdue: DigestTask[],
  people: { name: string; overdue: number; soon: number }[],
  names: Map<string, string>,
  appUrl: string,
  firmName: string,
): string {
  const c = d.counts;
  let body = tiles([
    { value: c.overdue, label: "Overdue", tone: c.overdue ? "red" : "green", href: `${appUrl}/tasks?due=overdue` },
    { value: c.due_this_week, label: "Due this week", tone: "amber", href: `${appUrl}/tasks?due=week` },
    { value: c.waiting_on_client, label: "Waiting on client", tone: "violet", href: `${appUrl}/tasks?status=waiting_on_client` },
    { value: c.ready_for_review, label: "Ready for review", tone: "sky", href: `${appUrl}/tasks?status=ready_for_review` },
    { value: c.follow_ups_today, label: "Follow-ups today", tone: "indigo", href: `${appUrl}/tasks?due=followup` },
    { value: c.completed_this_month, label: "Done this month", tone: "green", href: `${appUrl}/tasks?due=done` },
  ]);
  if (people.length) {
    const th = (s: string, align = "left") =>
      `<td align="${align}" style="padding:8px 12px;font-family:${FONT};font-size:12px;font-weight:600;color:${C.muted};text-transform:uppercase;letter-spacing:0.04em;border-bottom:1px solid ${C.border}">${s}</td>`;
    const rows = people
      .map((p, i) => {
        const line = i < people.length - 1 ? `border-bottom:1px solid ${C.border};` : "";
        const td = (inner: string, align = "left") =>
          `<td align="${align}" style="${line}padding:9px 12px;font-family:${FONT};font-size:14px;color:${C.text}">${inner}</td>`;
        return `<tr>${td(esc(p.name))}${td(p.overdue ? pill(String(p.overdue), "red") : `<span style="color:${C.muted}">0</span>`, "right")}${td(String(p.soon), "right")}</tr>`;
      })
      .join("");
    body +=
      heading("Team", people.length, "indigo") +
      `<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${C.border};border-radius:8px">
<tr>${th("Person")}${th("Overdue", "right")}${th("Due in 7 days", "right")}</tr>${rows}</table></td></tr>`;
  }
  if (overdue.length) {
    const late = [...overdue].sort(byDueThenClient);
    const r = cards(late, MAX_CARDS, (t) =>
      card(t, appUrl, "red", {
        right: lateBlock(t, d.today),
        assignee: t.assigned_to ? (names.get(t.assigned_to) ?? "Former user") : "Not assigned",
      }),
    );
    body += heading("Overdue tasks", late.length, "red", "oldest first") + r.html + moreLink(late.length - r.shown, `${appUrl}/tasks?due=overdue`);
  } else {
    body += banner("No overdue tasks. Well done!", "green");
  }
  const b = (n: number) => `<b style="color:${C.text}">${n}</b>`;
  return layout({
    preheader: `${c.overdue} overdue, ${c.due_this_week} due this week, ${c.ready_for_review} ready for review`,
    greeting: `Good morning, ${user.name}`,
    intro: `Here is the firm today: ${b(c.overdue)} overdue, ${b(c.due_this_week)} due this week and ${b(c.ready_for_review)} waiting for your review. Tap a number to open that list.`,
    today: d.today,
    firmName,
    body,
    cta: button(`${appUrl}/dashboard`, "Open the dashboard"),
  });
}

/** N1: one person's tasks that are overdue or due within 7 days. Null if they have none. */
export function staffEmail(d: Digest, user: DigestUser, opts: { firmName: string; appUrl: string }): MorningEmail | null {
  const mine = d.tasks.filter((t) => t.assigned_to === user.id);
  if (!mine.length) return null;
  const overdue = mine.filter((t) => t.due_date < d.today);
  const soon = mine.filter((t) => t.due_date >= d.today && t.due_date <= plusDays(d.today, 7));
  const lines = [
    `Good morning ${user.name},`,
    "",
    `Your tasks for ${ddmmyyyy(d.today)}: ${overdue.length} overdue, ${soon.length} due in the next 7 days.`,
  ];
  if (overdue.length) lines.push("", `OVERDUE (${overdue.length})`, ...overdue.map((t) => taskLine(t, d.today)));
  if (soon.length) lines.push("", `DUE IN THE NEXT 7 DAYS (${soon.length})`, ...soon.map((t) => taskLine(t, d.today)));
  lines.push("", `Open your tasks: ${opts.appUrl}/tasks`, "", opts.firmName);
  const parts = [overdue.length && `${overdue.length} overdue`, soon.length && `${soon.length} due this week`].filter(Boolean);
  return {
    userId: user.id,
    kind: "staff",
    to: user.email,
    subject: `Your tasks today: ${parts.join(", ")} (${ddmmyyyy(d.today)})`,
    text: lines.join("\n"),
    html: staffHtml(d, user, overdue, soon, opts.appUrl, opts.firmName),
  };
}

/** N2: the firm summary for a partner (dashboard counts plus the overdue list). Always sent. */
export function partnerEmail(d: Digest, user: DigestUser, opts: { firmName: string; appUrl: string }): MorningEmail {
  const names = new Map(d.users.map((u) => [u.id, u.name]));
  const overdue = d.tasks.filter((t) => t.due_date < d.today);
  const c = d.counts;
  const lines = [
    `Good morning ${user.name},`,
    "",
    `Firm summary for ${ddmmyyyy(d.today)}`,
    "",
    `Overdue: ${c.overdue}`,
    `Due this week: ${c.due_this_week}`,
    `Waiting on client: ${c.waiting_on_client}`,
    `Ready for review: ${c.ready_for_review}`,
    `Completed this month: ${c.completed_this_month}`,
    `Follow-ups due today: ${c.follow_ups_today}`,
  ];
  // Per person: overdue and due within 7 days, for a quick workload view.
  const byUser = new Map<string, { overdue: number; soon: number }>();
  for (const t of d.tasks) {
    const key = t.assigned_to ?? "";
    const row = byUser.get(key) ?? { overdue: 0, soon: 0 };
    if (t.due_date < d.today) row.overdue++;
    else row.soon++;
    byUser.set(key, row);
  }
  const rows = [...byUser.entries()]
    .map(([id, v]) => ({ name: id ? (names.get(id) ?? "Former user") : "Not assigned", ...v }))
    .sort((a, b) => b.overdue - a.overdue || b.soon - a.soon || a.name.localeCompare(b.name));
  if (rows.length) {
    lines.push("", "BY PERSON (overdue / due in 7 days)");
    for (const r of rows) lines.push(`• ${r.name}: ${r.overdue} / ${r.soon}`);
  }
  if (overdue.length) {
    lines.push(
      "",
      `OVERDUE TASKS (${overdue.length})`,
      ...overdue.map((t) => taskLine(t, d.today, t.assigned_to ? (names.get(t.assigned_to) ?? "Former user") : "Not assigned")),
    );
  } else {
    lines.push("", "No overdue tasks. Well done!");
  }
  lines.push("", `Open the dashboard: ${opts.appUrl}/dashboard`, "", opts.firmName);
  return {
    userId: user.id,
    kind: "partner",
    to: user.email,
    subject: `Firm summary: ${c.overdue} overdue, ${c.due_this_week} due this week (${ddmmyyyy(d.today)})`,
    text: lines.join("\n"),
    html: partnerHtml(d, user, overdue, rows, names, opts.appUrl, opts.firmName),
  };
}

/** Every 8 AM email for one firm: a summary for each partner, a task list for everyone with tasks. */
export function morningEmails(d: Digest, opts: { firmName: string; appUrl: string }): MorningEmail[] {
  const out: MorningEmail[] = [];
  for (const u of d.users) {
    if (!u.email) continue;
    if (u.role === "partner") out.push(partnerEmail(d, u, opts));
    const own = staffEmail(d, u, opts);
    if (own) out.push(own);
  }
  return out;
}
