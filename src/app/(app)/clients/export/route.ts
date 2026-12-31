import { NextResponse, type NextRequest } from "next/server";
import { getSession, can } from "@/lib/session";
import { CLIENT_TYPE_LABELS } from "@/lib/clients";
import { XLSX_TYPE, clientWorkbook } from "@/lib/excel";

const GST_FILING_WORDS: Record<string, string> = { monthly: "Monthly", qrmp: "QRMP", composition: "Composition" };
import { findClients, firmStaff, parseFilters } from "../query";

// Client list as Excel, with the same filters as the screen. The columns match
// the import template, so the file can be edited and imported again.
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session || !can(session, "clients_export")) return new NextResponse("Not allowed", { status: 403 });

  const filters = parseFilters(Object.fromEntries(request.nextUrl.searchParams), session);
  const [{ clients, error }, staff] = await Promise.all([findClients(filters, { all: true }), firmStaff()]);
  if (error) return new NextResponse(`Could not read clients: ${error}`, { status: 500 });
  const staffName = new Map(staff.map((s) => [s.id, s.name]));

  const body = await clientWorkbook(
    clients.map((c) => ({
      client_code: c.client_code ?? "",
      name: c.name,
      type: c.type ? CLIENT_TYPE_LABELS[c.type] : "",
      pan: c.pan ?? "",
      gstins: c.gstins.join(", "),
      gstin_names: c.gstins.some((g) => c.gstin_info?.[g]?.label) ? c.gstins.map((g) => c.gstin_info?.[g]?.label ?? "").join(", ") : "",
      gstin_schemes: c.gstins.some((g) => c.gstin_info?.[g]?.scheme)
        ? c.gstins.map((g) => GST_FILING_WORDS[c.gstin_info?.[g]?.scheme ?? ""] ?? "").join(", ")
        : "",
      tan: c.tan ?? "",
      cin_llpin: c.cin_llpin ?? "",
      contact_person: c.contact_person ?? "",
      mobile: c.mobile ?? "",
      whatsapp_number: c.whatsapp_number ?? "",
      email: c.email ?? "",
      staff: c.default_staff_id ? (staffName.get(c.default_staff_id) ?? "") : "",
      reviewer: c.default_reviewer_id ? (staffName.get(c.default_reviewer_id) ?? "") : "",
      remarks: c.remarks ?? "",
      tags: (c.tags ?? []).join(", "),
      active: c.active ? "Yes" : "No",
    })),
    { template: false },
  );

  // File name with today's date in IST, e.g. clients-30-11-2026.xlsx
  const today = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata" }).format(new Date()).replaceAll("/", "-");
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": XLSX_TYPE,
      "Content-Disposition": `attachment; filename="clients-${today}.xlsx"`,
    },
  });
}
