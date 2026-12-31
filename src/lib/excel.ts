import "server-only";
import ExcelJS from "exceljs";
import { CLIENT_TYPES, CLIENT_TYPE_LABELS, EXCEL_COLUMNS, matchHeader, type ClientInput } from "@/lib/clients";

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The text a person sees in a cell, whatever Excel stored (number, link, formula ...). */
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return Number.isInteger(value) ? value.toFixed(0) : String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((t) => t.text).join("");
    if ("text" in value && typeof value.text === "string") return value.text; // hyperlink
    if ("result" in value) return cellText(value.result as ExcelJS.CellValue); // formula
    if ("error" in value) return "";
  }
  return String(value);
}

export type SheetRow = { rowNumber: number; input: ClientInput };
export type ReadResult = { rows: SheetRow[]; ignoredHeaders: string[] } | { error: string };

/**
 * Reads client rows from an .xlsx file. Finds the heading row (the one with a
 * "Client name" column) in the first sheet that has one, so the template's
 * instructions sheet or a title row above the headings do no harm.
 */
export async function readClientSheet(data: ArrayBuffer): Promise<ReadResult> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(data as unknown as Parameters<typeof wb.xlsx.load>[0]);
  } catch {
    return {
      error:
        "Could not read this file. Please save it as an Excel Workbook (.xlsx) and try again. Old .xls and .csv files are not supported.",
    };
  }

  for (const ws of wb.worksheets) {
    for (let h = 1; h <= Math.min(10, ws.rowCount); h++) {
      const columns = new Map<number, keyof ClientInput>();
      const ignoredHeaders: string[] = [];
      ws.getRow(h).eachCell((cell, col) => {
        const text = cellText(cell.value).trim();
        const key = matchHeader(text);
        if (key && ![...columns.values()].includes(key)) columns.set(col, key);
        else if (text) ignoredHeaders.push(text);
      });
      if (![...columns.values()].includes("name")) continue;

      const rows: SheetRow[] = [];
      for (let r = h + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const input: ClientInput = {};
        let any = false;
        for (const [col, key] of columns) {
          const text = cellText(row.getCell(col).value).trim();
          if (text) {
            input[key] = text;
            any = true;
          }
        }
        if (any) rows.push({ rowNumber: r, input });
      }
      return { rows, ignoredHeaders };
    }
  }
  return {
    error: 'Could not find the heading row. The sheet needs a column headed "Client name". Download the template to see the layout.',
  };
}

/**
 * Builds the client workbook used for both the blank template and the export.
 * `people` gives the "Assigned staff" and "Reviewer" columns a drop-down of
 * names (kept on a "Team" sheet, because Excel limits lists typed into a cell).
 */
export async function clientWorkbook(rows: ClientInput[], opts: { template: boolean; people?: { staff: string[]; reviewers: string[] } }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Task Management App";
  const ws = wb.addWorksheet("Clients", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = EXCEL_COLUMNS.map((c) => ({
    header: c.key === "name" && opts.template ? `${c.header}*` : c.header,
    key: c.key,
    width: c.width,
    // Text format, so Excel keeps leading zeros and long numbers as typed.
    style: { numFmt: "@" },
  }));
  const header = ws.getRow(1);
  header.font = { bold: true };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };

  for (const r of rows) ws.addRow(r);

  const typeCol = EXCEL_COLUMNS.findIndex((c) => c.key === "type") + 1;
  const activeCol = EXCEL_COLUMNS.findIndex((c) => c.key === "active") + 1;
  const lastRow = Math.max(rows.length + 1, 1000);
  for (let r = 2; r <= lastRow; r++) {
    ws.getCell(r, typeCol).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [`"${CLIENT_TYPES.map((t) => CLIENT_TYPE_LABELS[t]).join(",")}"`],
    };
    ws.getCell(r, activeCol).dataValidation = { type: "list", allowBlank: true, formulae: ['"Yes,No"'] };
  }

  if (opts.people) {
    const lists = [
      { key: "staff", letter: "A", header: "Assigned staff", names: opts.people.staff },
      { key: "reviewer", letter: "B", header: "Reviewer", names: opts.people.reviewers },
    ];
    const team = wb.addWorksheet("Team");
    team.columns = lists.map((l) => ({ header: l.header, width: 28 }));
    team.getRow(1).font = { bold: true };
    for (const l of lists) {
      if (!l.names.length) continue;
      l.names.forEach((n, i) => {
        team.getCell(`${l.letter}${i + 2}`).value = n;
      });
      const col = EXCEL_COLUMNS.findIndex((c) => c.key === l.key) + 1;
      const range = `Team!$${l.letter}$2:$${l.letter}$${l.names.length + 1}`;
      for (let r = 2; r <= lastRow; r++) {
        ws.getCell(r, col).dataValidation = { type: "list", allowBlank: true, formulae: [range] };
      }
    }
  }

  if (opts.template) {
    const help = wb.addWorksheet("How to fill");
    help.columns = [
      { header: "Column", key: "header", width: 20 },
      { header: "What to enter", key: "note", width: 90 },
    ];
    help.getRow(1).font = { bold: true };
    for (const c of EXCEL_COLUMNS) help.addRow({ header: c.header, note: c.note });
    help.addRow({});
    help.addRow({ header: "Tips", note: "Fill one client per row on the Clients sheet, starting on row 2. Keep the headings in row 1." });
    help.addRow({ header: "Example", note: "SBS001 | Shah Traders | Firm | AAAFS1234K | 24AAAFS1234K1ZH | ... | 9825012345 | ... | Vidhi | Sagar | ... | Yes" });
    help.addRow({ header: "More than one GSTIN", note: "GSTIN: 24AAAFS1234K1ZH, 27AAAFS1234K1ZD | GSTIN short names: Ahmedabad, Mumbai branch | GST filing: Monthly, QRMP. Each GSTIN gets its own GST tasks." });
    help.addRow({ header: "Composition clients", note: "Write Composition under GST filing. The client then gets CMP-08 and GSTR-4 instead of GSTR-1, GSTR-3B and GSTR-9 when you map compliances." });
    help.addRow({ header: "Tags", note: "Tags: ITR only, Family returns. A client can have up to 10 tags; each is at most 30 characters." });
    help.addRow({ header: "", note: "Clients whose client code is already in the app are skipped, so a file can be imported again safely." });
    help.addRow({ header: "", note: "To tag clients already in the app, tick them on the Clients page and use Add tag." });
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}
