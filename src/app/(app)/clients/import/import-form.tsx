"use client";

import { TableScroll } from "@/components/ui/table-scroll";
import Link from "next/link";
import { useActionState, useRef, useState, startTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { importClients, type ImportRow, type ImportState } from "./actions";

const STATUS_LABEL: Record<ImportRow["status"], string> = {
  error: "Has errors",
  exists: "Already in app",
  new: "Will be added",
};

export function ImportForm() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importClients, {});
  const formRef = useRef<HTMLFormElement>(null);
  const [fileSig, setFileSig] = useState("");
  const [show, setShow] = useState<"problems" | "all">("problems");

  // Submit without React resetting the form, so the chosen file stays selected.
  function run(intent: "preview" | "import") {
    const fd = new FormData(formRef.current!);
    fd.set("intent", intent);
    fd.set("fileSig", fileSig);
    startTransition(() => action(fd));
  }

  if (state.added !== undefined) {
    return (
      <div className="flex flex-col gap-3">
        <Alert tone="success">
          {state.added === 0 ? "No new clients to add." : `${state.added} clients added.`}
        </Alert>
        <div className="flex gap-2">
          <Link href="/clients" className={buttonVariants()}>
            Go to clients
          </Link>
          <Button variant="outline" onClick={() => window.location.reload()}>
            Import another file
          </Button>
        </div>
      </div>
    );
  }

  const rows = state.fileSig === fileSig ? state.rows : undefined;
  const count = (s: ImportRow["status"]) => rows?.filter((r) => r.status === s).length ?? 0;
  const nNew = count("new");
  const nErr = count("error");
  const nExists = count("exists");
  const nWarn = rows?.filter((r) => r.status === "new" && r.warnings.length).length ?? 0;
  const shown = (rows ?? []).filter((r) => show === "all" || r.status === "error" || r.warnings.length);

  return (
    <div className="flex flex-col gap-4">
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          run("preview");
        }}
        className="flex flex-wrap items-center gap-3"
      >
        <input
          type="file"
          name="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          required
          onChange={(e) => {
            const f = e.target.files?.[0];
            setFileSig(f ? `${f.name}|${f.size}|${f.lastModified}` : "");
          }}
          className="text-sm file:mr-3 file:rounded-lg file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm"
        />
        <Button type="submit" variant={rows ? "outline" : "default"} disabled={pending || !fileSig}>
          {pending ? "Working…" : rows ? "Check again" : "Check file"}
        </Button>
      </form>

      {state.error && <Alert tone="error">{state.error}</Alert>}

      {rows && (
        <>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div className="rounded-lg border border-green-600/30 bg-green-600/10 px-3 py-2">
              <span className="text-lg font-semibold">{nNew}</span> will be added
              {nWarn > 0 && <span className="text-muted-foreground"> ({nWarn} with warnings)</span>}
            </div>
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2">
              <span className="text-lg font-semibold">{nErr}</span> have errors and will be left out
            </div>
            <div className="rounded-lg border bg-muted px-3 py-2">
              <span className="text-lg font-semibold">{nExists}</span> already in the app, will be skipped
            </div>
          </div>

          {state.ignoredHeaders && state.ignoredHeaders.length > 0 && (
            <Alert>These columns were not recognised and will be ignored: {state.ignoredHeaders.join(", ")}.</Alert>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => run("import")} disabled={pending || nNew === 0}>
              {pending ? "Working…" : `Import ${nNew} client${nNew === 1 ? "" : "s"}`}
            </Button>
            {nErr > 0 && (
              <span className="text-sm text-muted-foreground">
                Or fix the errors in Excel, save, choose the file again above and check it.
              </span>
            )}
          </div>

          <div className="flex gap-2 text-sm">
            <button
              type="button"
              onClick={() => setShow("problems")}
              className={cn("rounded px-2 py-1", show === "problems" ? "bg-muted font-medium" : "text-muted-foreground")}
            >
              Rows with errors or warnings
            </button>
            <button
              type="button"
              onClick={() => setShow("all")}
              className={cn("rounded px-2 py-1", show === "all" ? "bg-muted font-medium" : "text-muted-foreground")}
            >
              All rows ({rows.length})
            </button>
          </div>

          <TableScroll tall className="rounded-lg border">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Row</th>
                  <th className="px-3 py-2 font-medium">Client</th>
                  <th className="px-3 py-2 font-medium">Code</th>
                  <th className="px-3 py-2 font-medium">PAN</th>
                  <th className="px-3 py-2 font-medium">Result</th>
                  <th className="px-3 py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((r) => (
                  <tr key={r.row} className={cn(r.status === "error" && "bg-destructive/5")}>
                    <td className="px-3 py-2">{r.row}</td>
                    <td className="px-3 py-2">{r.name || <span className="text-muted-foreground">(no name)</span>}</td>
                    <td className="px-3 py-2">{r.code}</td>
                    <td className="px-3 py-2 font-mono text-xs">{r.pan}</td>
                    <td
                      className={cn(
                        "px-3 py-2 whitespace-nowrap",
                        r.status === "error" && "font-medium text-destructive",
                        r.status === "new" && "text-green-700",
                      )}
                    >
                      {STATUS_LABEL[r.status]}
                    </td>
                    <td className="px-3 py-2">
                      {r.errors.map((e) => (
                        <div key={e} className="text-destructive">
                          {e}
                        </div>
                      ))}
                      {r.warnings.map((w) => (
                        <div key={w} className="text-amber-700">
                          Warning: {w}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                      No errors or warnings. All rows look good.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </TableScroll>
        </>
      )}
    </div>
  );
}
