import { NextResponse } from "next/server";
import { getSession, can } from "@/lib/session";
import { XLSX_TYPE, clientWorkbook } from "@/lib/excel";
import { firmStaff } from "../query";

// Blank client import template (partners and managers).
export async function GET() {
  const session = await getSession();
  if (!session || !can(session, "clients_edit")) return new NextResponse("Not allowed", { status: 403 });

  // Names to pick from; two people with the same name are listed by email, as the import needs.
  const active = (await firmStaff()).filter((u) => u.active);
  const pickName = (u: (typeof active)[number]) =>
    active.filter((x) => x.name.toLowerCase() === u.name.toLowerCase()).length > 1 ? u.email : u.name;
  const people = {
    staff: active.map(pickName),
    reviewers: active.filter((u) => u.role !== "staff").map(pickName),
  };
  const body = await clientWorkbook([], { template: true, people });
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": XLSX_TYPE,
      "Content-Disposition": 'attachment; filename="client-import-template.xlsx"',
    },
  });
}
