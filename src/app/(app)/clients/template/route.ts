import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { XLSX_TYPE, clientWorkbook } from "@/lib/excel";

// Blank client import template (partners and managers).
export async function GET() {
  const session = await getSession();
  if (!session || session.user.role === "staff") return new NextResponse("Not allowed", { status: 403 });

  const body = await clientWorkbook([], { template: true });
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": XLSX_TYPE,
      "Content-Disposition": 'attachment; filename="client-import-template.xlsx"',
    },
  });
}
