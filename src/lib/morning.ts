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
export type MorningEmail = { userId: string; kind: "staff" | "partner"; to: string; subject: string; text: string };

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
  if (byUser.size) {
    lines.push("", "BY PERSON (overdue / due in 7 days)");
    const rows = [...byUser.entries()]
      .map(([id, v]) => ({ name: id ? (names.get(id) ?? "Former user") : "Not assigned", ...v }))
      .sort((a, b) => b.overdue - a.overdue || b.soon - a.soon || a.name.localeCompare(b.name));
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
