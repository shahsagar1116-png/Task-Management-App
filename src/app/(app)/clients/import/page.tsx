import Link from "next/link";
import { requireSession, can } from "@/lib/session";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { NotAllowed } from "../../not-allowed";
import { ImportForm } from "./import-form";

export const metadata = { title: "Import clients" };

export default async function ImportPage() {
  const session = await requireSession();
  if (!can(session, "clients_edit")) return <NotAllowed who="someone allowed to add and import clients" />;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/clients" className="text-sm text-muted-foreground hover:underline">
          ← Clients
        </Link>
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Import clients from Excel</h1>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>1. Get the template</CardTitle>
          <CardDescription>
            Fill one client per row. The “How to fill” sheet explains each column. Only the client name is required. You
            can also use your own sheet if its headings match the template.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* A plain link, because this downloads a file rather than opening a page. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/clients/template" className={buttonVariants({ variant: "outline" })}>
            Download template
          </a>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>2. Check and import</CardTitle>
          <CardDescription>
            Nothing is saved when you check the file. You will see every row with its errors first. Rows with errors are
            left out; clients already in the app are skipped.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ImportForm />
        </CardContent>
      </Card>
    </div>
  );
}
