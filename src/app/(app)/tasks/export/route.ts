import ExcelJS from "exceljs";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { XLSX_TYPE } from "@/lib/excel";
import { formatDate } from "@/lib/format";
import { todayIst } from "@/lib/compliance";
import { PRIORITY_LABELS, TASK_STATUS_LABELS, dueTone } from "@/lib/tasks";
import { stepsText } from "@/lib/steps";
import { findTasks, parseFilters, userOptions } from "../query";

// Task list as Excel (T7), with the same filters and order as the screen. Staff get
// their own tasks only, because Row Level Security limits what is read.
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return new NextResponse("Not allowed", { status: 403 });

  const filters = parseFilters(Object.fromEntries(request.nextUrl.searchParams), session);
  const [{ tasks, error }, users] = await Promise.all([findTasks(filters, { all: true, docs: true }), userOptions()]);
  if (error) return new NextResponse(`Could not read tasks: ${error}`, { status: 500 });
  const name = new Map(users.map((u) => [u.id, u.name]));
  const today = todayIst();

  const wb = new ExcelJS.Workbook();
  wb.creator = "Task Management App";
  const ws = wb.addWorksheet("Tasks", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "Task", key: "title", width: 40 },
    { header: "Client code", key: "code", width: 12 },
    { header: "Client", key: "client", width: 30 },
    { header: "Client tags", key: "tags", width: 22 },
    { header: "Compliance", key: "compliance", width: 26 },
    { header: "Period", key: "period", width: 16 },
    { header: "GSTIN", key: "gstin", width: 18 },
    { header: "Status", key: "status", width: 18 },
    { header: "Steps", key: "steps", width: 13 },
    { header: "Documents", key: "documents", width: 16 },
    { header: "Priority", key: "priority", width: 10 },
    { header: "Due date", key: "due", width: 12 },
    { header: "Overdue", key: "overdue", width: 9 },
    { header: "Assigned to", key: "assignee", width: 18 },
    { header: "Reviewer", key: "reviewer", width: 18 },
    { header: "Next follow-up", key: "next", width: 14 },
    { header: "Filed / completed on", key: "completed", width: 18 },
    { header: "ARN / Ack. no.", key: "ack", width: 22 },
    { header: "Remarks", key: "remarks", width: 40 },
    { header: "Source", key: "source", width: 10 },
    { header: "Created on", key: "created", width: 12 },
  ];
  const header = ws.getRow(1);
  header.font = { bold: true };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };

  for (const t of tasks) {
    const row = ws.addRow({
      title: t.title,
      code: t.clients?.client_code ?? "",
      client: t.clients?.name ?? "",
      tags: (t.clients?.tags ?? []).join(", "),
      compliance: t.compliance_types?.name ?? "",
      period: t.period_label ?? "",
      gstin: t.gstin ?? "",
      status: TASK_STATUS_LABELS[t.status],
      steps: stepsText(t.steps_total, t.steps_done) ?? "",
      documents: t.task_documents?.length ? `${t.task_documents.filter((d) => d.received).length} of ${t.task_documents.length} received` : "",
      priority: PRIORITY_LABELS[t.priority],
      due: formatDate(t.due_date),
      overdue: dueTone(t.due_date, t.status, today) === "overdue" ? "Yes" : "",
      assignee: t.assigned_to ? (name.get(t.assigned_to) ?? "") : "",
      reviewer: t.reviewer_id ? (name.get(t.reviewer_id) ?? "") : "",
      next: formatDate(t.next_follow_up_on),
      completed: formatDate(t.completed_on),
      ack: t.acknowledgement_no ?? "",
      remarks: t.remarks ?? "",
      created: formatDate(t.created_at),
      source: t.source === "recurring" ? "Recurring" : "Manual",
    });
    if (dueTone(t.due_date, t.status, today) === "overdue") row.getCell("due").font = { color: { argb: "FFDC2626" }, bold: true };
  }

  const stamp = formatDate(today);
  return new NextResponse(new Uint8Array(await wb.xlsx.writeBuffer()), {
    headers: {
      "Content-Type": XLSX_TYPE,
      "Content-Disposition": `attachment; filename="tasks-${stamp}.xlsx"`,
    },
  });
}
