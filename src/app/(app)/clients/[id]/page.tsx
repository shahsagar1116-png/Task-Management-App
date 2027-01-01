import { TableScroll } from "@/components/ui/table-scroll";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { notFound } from "next/navigation";
import { requireSession, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CLIENT_COLUMNS, CLIENT_TYPE_LABELS, type Client } from "@/lib/clients";
import { CLOSED_STATUSES, type TaskStatus } from "@/lib/tasks";
import { DueDate, StatusBadge, StepsProgress } from "../../tasks/ui";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { firmStaff } from "../query";
import { Tag, Tags, clientTagHref } from "@/components/ui/tag";
import { DeleteClientButton } from "./delete-button";
import { GST_SCHEME_LABELS, defaultMappingGstins, gstCompositionFits, gstState, isCompositionReturn, gstinName, type GstinInfo } from "@/lib/gst";
import { canReview } from "@/lib/reviewers";
import { MappingForm, type MappingRow } from "./mapping-form";
import { defaultStartPeriod, periodOptions, todayIst } from "@/lib/compliance";
import { listComplianceTypes, openExtensions } from "@/lib/compliance-db";

export const metadata = { title: "Client" };

const TABS = [
  { key: "profile", label: "Profile" },
  { key: "compliances", label: "Compliances" },
  { key: "open", label: "Open tasks" },
  { key: "completed", label: "Completed tasks" },
  { key: "followups", label: "Follow-up history" },
] as const;
type Tab = (typeof TABS)[number]["key"];

type TaskRow = {
  id: string;
  title: string;
  period_label: string | null;
  status: TaskStatus;
  due_date: string | null;
  completed_on: string | null;
  acknowledgement_no: string | null;
  assigned_to: string | null;
  steps_total: number;
  steps_done: number;
};

const CHANNEL_LABELS: Record<string, string> = { whatsapp: "WhatsApp", email: "Email", call: "Call" };

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; saved?: string; error?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "profile";

  const supabase = await createClient();
  // Login check and queries at the same time; Row Level Security limits the rows.
  const [session, { data: c }, staff] = await Promise.all([
    requireSession(),
    supabase.from("clients").select(CLIENT_COLUMNS).eq("id", id).maybeSingle<Client>(),
    firmStaff(),
  ]);
  // Archived clients are visible only to those who may unarchive them.
  if (!c || (c.is_deleted && !can(session, "clients_archive"))) notFound();

  const staffName = new Map(staff.map((s) => [s.id, s.name]));

  return (
    <div className="flex flex-col gap-4">
      <Link href="/clients" className="-mb-2 w-fit text-sm text-muted-foreground hover:text-indigo-600">
        ← Clients
      </Link>
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/70 bg-card p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_30px_-18px_rgba(15,23,42,0.18)] sm:p-6">
        <div aria-hidden className="absolute inset-x-0 top-0 h-14 bg-gradient-to-r from-indigo-100 to-indigo-50/60" />
        <div className="relative flex flex-wrap items-end gap-4 pt-3">
        <div className="flex w-full min-w-0 items-end gap-4 sm:w-auto sm:flex-1">
          <Avatar name={c.name} size="xl" square className="h-16 w-16 text-xl shadow-md ring-4" />
          <div className="min-w-0">
          <h1 className="text-[1.5rem] font-semibold leading-tight tracking-tight text-slate-900 sm:text-[1.65rem]">{c.name}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {c.client_code && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">{c.client_code}</span>}
            {c.type && <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-medium text-indigo-700">{CLIENT_TYPE_LABELS[c.type]}</span>}
            {c.pan && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-slate-600">PAN {c.pan}</span>}
            {(c.tags ?? []).map((t) => (
              <Tag key={t} tag={t} href={clientTagHref(t)} className="px-2.5" />
            ))}
          </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          {!c.is_deleted && c.active && (
            <Link href={`/tasks/new?client=${c.id}`} className={buttonVariants()}>
              New task
            </Link>
          )}
          {can(session, "clients_edit") && !c.is_deleted && (
            <Link href={`/clients/${c.id}/edit`} className={buttonVariants({ variant: "outline" })}>
              Edit
            </Link>
          )}
          {can(session, "clients_archive") && <DeleteClientButton id={c.id} name={c.name} deleted={c.is_deleted} />}
        </div>
        </div>
      </section>

      {sp.saved && <Alert tone="success">Client saved.</Alert>}
      {sp.error && <Alert tone="error">{sp.error}</Alert>}
      {c.is_deleted && <Alert tone="error">This client is archived. Click “Unarchive client” to bring it back.</Alert>}
      {!c.active && !c.is_deleted && <Alert>This client is marked inactive.</Alert>}

      <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 text-sm sm:mx-0 sm:w-fit sm:rounded-xl sm:bg-slate-200/60 sm:p-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "profile" ? `/clients/${c.id}` : `/clients/${c.id}?tab=${t.key}`}
            className={cn(
              "whitespace-nowrap rounded-lg px-3.5 py-1.5 font-medium transition",
              tab === t.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <Card>
        <CardContent className="pt-6">
          {tab === "profile" && <Profile c={c} staffName={staffName} />}
          {tab === "compliances" &&
            (can(session, "compliance_mapping") && !c.is_deleted ? (
              <EditCompliances
                clientId={c.id}
                gstins={c.gstins}
                gstinInfo={c.gstin_info ?? {}}
                defaultStaff={c.default_staff_id}
                staff={staff.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name }))}
                reviewers={staff.filter(canReview).map((s) => ({ id: s.id, name: s.name }))}
                clientReviewer={c.default_reviewer_id}
                canChangeTasks={can(session, "tasks_assign")}
              />
            ) : (
              <Compliances clientId={c.id} clientReviewer={c.default_reviewer_id} staffName={staffName} gstinInfo={c.gstin_info ?? {}} multi={c.gstins.length > 1} />
            ))}
          {(tab === "open" || tab === "completed") && (
            <Tasks clientId={c.id} closed={tab === "completed"} staffName={staffName} isStaff={!can(session, "tasks_all")} />
          )}
          {tab === "followups" && <FollowUps clientId={c.id} staffName={staffName} />}
        </CardContent>
      </Card>
    </div>
  );
}

function Profile({ c, staffName }: { c: Client; staffName: Map<string, string> }) {
  const rows: [string, React.ReactNode][] = [
    ["Type", c.type ? CLIENT_TYPE_LABELS[c.type] : ""],
    ["PAN", c.pan],
    [
      "GSTIN",
      c.gstins.map((g) => {
        const d = c.gstin_info?.[g];
        const extra = [d?.label, gstState(g), d?.scheme ? GST_SCHEME_LABELS[d.scheme] : null].filter(Boolean).join(" · ");
        return (
          <div key={g}>
            {g}
            {extra && <span className="ml-2 font-sans text-xs text-muted-foreground">{extra}</span>}
          </div>
        );
      }),
    ],
    ["TAN", c.tan],
    ["CIN / LLPIN", c.cin_llpin],
    ["Contact person", c.contact_person],
    ["Mobile", c.mobile],
    ["WhatsApp number", c.whatsapp_number],
    ["Email", c.email],
    ["Assigned staff", c.default_staff_id ? staffName.get(c.default_staff_id) : ""],
    ["Reviewer", c.default_reviewer_id ? staffName.get(c.default_reviewer_id) : ""],
    ["Tags", <Tags key="t" tags={c.tags ?? []} hrefFor={clientTagHref} />],
    ["Remarks", <span key="r" className="whitespace-pre-wrap">{c.remarks}</span>],
    ["Status", c.active ? "Active" : "Inactive"],
    ["Added on", formatDate(c.created_at)],
    ["Last changed", formatDate(c.updated_at)],
  ];
  return (
    <dl className="grid grid-cols-[minmax(0,7.5rem)_1fr] gap-x-4 gap-y-3 text-sm sm:grid-cols-[180px_1fr] sm:gap-x-6">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className={cn("min-w-0 break-words", ["PAN", "GSTIN", "TAN", "CIN / LLPIN"].includes(k) && "font-mono")}>{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

async function EditCompliances({
  clientId,
  gstins,
  gstinInfo,
  defaultStaff,
  staff,
  reviewers,
  clientReviewer,
  canChangeTasks,
}: {
  clientId: string;
  gstins: string[];
  gstinInfo: GstinInfo;
  defaultStaff: string | null;
  staff: { id: string; name: string }[];
  reviewers: { id: string; name: string }[];
  clientReviewer: string | null;
  canChangeTasks: boolean;
}) {
  const supabase = await createClient();
  const [{ types }, extended, { data: maps }, { data: allSteps }] = await Promise.all([
    listComplianceTypes(supabase),
    openExtensions(supabase),
    supabase
      .from("client_compliances")
      .select("compliance_type_id, assigned_to, reviewer_id, start_period, end_period, active, gstins, steps_off, steps_extra")
      .eq("client_id", clientId)
      .eq("is_deleted", false)
      .returns<
        {
          compliance_type_id: string;
          assigned_to: string | null;
          reviewer_id: string | null;
          start_period: string | null;
          end_period: string | null;
          active: boolean;
          gstins: string[];
          steps_off: string[];
          steps_extra: string[];
        }[]
      >(),
    supabase
      .from("compliance_steps")
      .select("id, name, compliance_type_id")
      .eq("is_deleted", false)
      .order("position")
      .returns<{ id: string; name: string; compliance_type_id: string }[]>(),
  ]);
  if (!types.length) return <Empty>No compliance types yet. Run the Phase 3 database update first.</Empty>;
  const byType = new Map((maps ?? []).map((m) => [m.compliance_type_id, m]));
  // A GST return on the wrong side of the composition / regular line for this
  // client. One with a last period is fine: the client moved to or from composition.
  const schemeNote = (t: { code: string; category: string }, m: { active: boolean; end_period: string | null; gstins: string[] } | undefined) => {
    if (t.category !== "GST" || !gstins.length) return null;
    const wrong = (g: string) => !gstCompositionFits(t.code, gstinInfo[g]?.scheme);
    const on = !!m?.active;
    if (on ? m.end_period || !(m.gstins.length ? m.gstins : gstins).some(wrong) : !gstins.every(wrong)) return null;
    return isCompositionReturn(t.code) ? "Only for GSTINs set to Composition" : "Not for composition GSTINs";
  };
  const rows: MappingRow[] = types
    .filter((t) => t.frequency !== "one-time")
    .map((t) => {
      const m = byType.get(t.id);
      const periods = periodOptions(t);
      const start = m?.start_period ?? defaultStartPeriod(t, undefined, extended.get(t.id));
      const standard = (allSteps ?? [])
        .filter((s) => s.compliance_type_id === t.id)
        .map((s) => ({ id: s.id, name: s.name, on: !m?.steps_off.includes(s.id) }));
      const extra = m?.steps_extra ?? [];
      return {
        typeId: t.id,
        name: t.name,
        category: t.category,
        frequency: t.frequency,
        on: !!m?.active,
        staff: m ? (m.assigned_to ?? "") : (defaultStaff ?? ""),
        reviewer: m?.reviewer_id && reviewers.some((u) => u.id === m.reviewer_id) ? m.reviewer_id : "",
        start,
        end: m?.end_period ?? "",
        // GST compliances: which GSTINs (only asked when the client has more than one).
        gstins:
          t.category === "GST" && gstins.length > 1
            ? m?.active && m.gstins.length
              ? m.gstins
              : defaultMappingGstins(t.code, gstins, gstinInfo)
            : null,
        schemeNote: schemeNote(t, m),
        steps: standard.length || extra.length ? { standard, extra } : null,
        // Keep an older saved period selectable even if it is outside the usual range.
        periods: [start, m?.end_period].some((p) => p && !periods.includes(p))
          ? [...new Set([start, ...(m?.end_period ? [m.end_period] : []), ...periods])]
          : periods,
      };
    })
    // Ticked ones first, then by category.
    .sort((a, b) => Number(b.on) - Number(a.on));
  return (
    <MappingForm
      clientId={clientId}
      rows={rows}
      staff={staff}
      reviewers={reviewers}
      clientReviewer={reviewers.find((u) => u.id === clientReviewer) ?? null}
      canChangeTasks={canChangeTasks}
      gstins={gstins.map((g) => ({ gstin: g, name: gstinName(g, gstinInfo) }))}
    />
  );
}

async function Compliances({
  clientId,
  clientReviewer,
  staffName,
  gstinInfo,
  multi,
}: {
  clientId: string;
  clientReviewer: string | null;
  staffName: Map<string, string>;
  gstinInfo: GstinInfo;
  multi: boolean;
}) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("client_compliances")
    .select("id, assigned_to, reviewer_id, start_period, end_period, active, gstins, compliance_types(code, name, frequency)")
    .eq("client_id", clientId)
    .eq("is_deleted", false)
    .eq("active", true)
    .returns<
      {
        id: string;
        assigned_to: string | null;
        reviewer_id: string | null;
        start_period: string | null;
        end_period: string | null;
        active: boolean;
        gstins: string[];
        compliance_types: { code: string; name: string; frequency: string } | null;
      }[]
    >();
  if (!data?.length) return <Empty>No compliances mapped yet.</Empty>;
  return (
    <TableScroll>
    <table className="w-full text-left text-sm">
      <thead className="border-b text-muted-foreground">
        <tr>
          <th className="py-2 pr-4 font-medium">Compliance</th>
          <th className="py-2 pr-4 font-medium">Frequency</th>
          <th className="py-2 pr-4 font-medium">Assigned to</th>
          <th className="py-2 pr-4 font-medium">Reviewer</th>
          <th className="py-2 pr-4 font-medium">From</th>
          <th className="py-2 pr-4 font-medium">To</th>
          <th className="py-2 font-medium">Active</th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {data.map((m) => (
          <tr key={m.id}>
            <td className="py-2 pr-4">
              {m.compliance_types?.name}
              {multi && m.gstins.length > 0 && (
                <div className="text-xs text-muted-foreground">{m.gstins.map((g) => gstinName(g, gstinInfo)).join(", ")}</div>
              )}
            </td>
            <td className="py-2 pr-4 capitalize">{m.compliance_types?.frequency}</td>
            <td className="py-2 pr-4">{m.assigned_to ? staffName.get(m.assigned_to) : ""}</td>
            <td className="py-2 pr-4">{staffName.get(m.reviewer_id ?? clientReviewer ?? "")}</td>
            <td className="py-2 pr-4">{m.start_period}</td>
            <td className="py-2 pr-4">{m.end_period}</td>
            <td className="py-2">{m.active ? "Yes" : "No"}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </TableScroll>
  );
}

async function Tasks({
  clientId,
  closed,
  staffName,
  isStaff,
}: {
  clientId: string;
  closed: boolean;
  staffName: Map<string, string>;
  isStaff: boolean;
}) {
  const supabase = await createClient();
  const today = todayIst();
  const list = `(${CLOSED_STATUSES.join(",")})`;
  let q = supabase
    .from("tasks")
    .select("id, title, period_label, status, due_date, completed_on, acknowledgement_no, assigned_to, steps_total, steps_done")
    .eq("client_id", clientId)
    .eq("is_deleted", false);
  q = closed ? q.in("status", CLOSED_STATUSES) : q.not("status", "in", list);
  const { data } = await q
    .order(closed ? "completed_on" : "due_date", { ascending: !closed, nullsFirst: false })
    .limit(500)
    .returns<TaskRow[]>();

  if (!data?.length)
    return (
      <Empty>
        {closed ? "No completed tasks" : "No open tasks"}
        {isStaff ? " assigned to you or for your review" : ""} for this client yet.
      </Empty>
    );
  return (
    <TableScroll>
    <table className="w-full text-left text-sm">
      <thead className="border-b text-muted-foreground">
        <tr>
          <th className="py-2 pr-4 font-medium">Task</th>
          <th className="py-2 pr-4 font-medium">Period</th>
          <th className="py-2 pr-4 font-medium">Status</th>
          <th className="py-2 pr-4 font-medium">{closed ? "Filed / completed on" : "Due date"}</th>
          <th className="py-2 font-medium">{closed ? "ARN / Ack. no." : "Assigned to"}</th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {data.map((t) => (
          <tr key={t.id}>
            <td className="py-2 pr-4">
              <Link href={`/tasks/${t.id}`} className="text-primary hover:underline">
                {t.title}
              </Link>
              <StepsProgress total={t.steps_total} done={t.steps_done} />
            </td>
            <td className="py-2 pr-4">{t.period_label}</td>
            <td className="py-2 pr-4">
              <StatusBadge status={t.status} />
            </td>
            <td className="py-2 pr-4">
              {closed ? formatDate(t.completed_on) : <DueDate due={t.due_date} status={t.status} today={today} />}
            </td>
            <td className="py-2 font-mono text-xs">{closed ? t.acknowledgement_no : t.assigned_to ? staffName.get(t.assigned_to) : ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </TableScroll>
  );
}

async function FollowUps({ clientId, staffName }: { clientId: string; staffName: Map<string, string> }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("follow_ups")
    .select("id, task_id, channel, message, sent_by, sent_to, sent_on, client_response, next_follow_up_on, tasks(title)")
    .eq("client_id", clientId)
    .eq("is_deleted", false)
    .order("sent_on", { ascending: false })
    .limit(500)
    .returns<
      {
        id: string;
        task_id: string | null;
        channel: string;
        message: string | null;
        sent_by: string | null;
        sent_to: string | null;
        sent_on: string;
        client_response: string | null;
        next_follow_up_on: string | null;
        tasks: { title: string } | null;
      }[]
    >();
  if (!data?.length) return <Empty>No follow-ups yet.</Empty>;
  return (
    <TableScroll>
    <table className="w-full text-left text-sm">
      <thead className="border-b text-muted-foreground">
        <tr>
          <th className="py-2 pr-4 font-medium">Sent on</th>
          <th className="py-2 pr-4 font-medium">Channel</th>
          <th className="py-2 pr-4 font-medium">Task</th>
          <th className="py-2 pr-4 font-medium">Message</th>
          <th className="py-2 pr-4 font-medium">Sent by</th>
          <th className="py-2 pr-4 font-medium">Client response</th>
          <th className="py-2 font-medium">Next follow-up</th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {data.map((f) => (
          <tr key={f.id}>
            <td className="py-2 pr-4 whitespace-nowrap">{formatDate(f.sent_on)}</td>
            <td className="py-2 pr-4">
              {CHANNEL_LABELS[f.channel] ?? f.channel}
              {f.sent_to && <span className="block text-xs text-muted-foreground">{f.sent_to}</span>}
            </td>
            <td className="py-2 pr-4">{f.task_id ? <Link href={`/tasks/${f.task_id}`} className="text-primary hover:underline">{f.tasks?.title}</Link> : null}</td>
            <td className="py-2 pr-4 whitespace-pre-wrap">{f.message}</td>
            <td className="py-2 pr-4">{f.sent_by ? (staffName.get(f.sent_by) ?? "Someone") : "Automatic reminder"}</td>
            <td className="py-2 pr-4">{f.client_response}</td>
            <td className="py-2">{formatDate(f.next_follow_up_on)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </TableScroll>
  );
}
