import Link from "next/link";
import { requireSession, can } from "@/lib/session";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NotAllowed } from "../../not-allowed";
import { firmTags } from "../../clients/query";
import { AddTagsForm, TagRow } from "./tag-forms";

export const metadata = { title: "Client tags" };

export default async function TagsPage() {
  const [session, tags] = await Promise.all([requireSession(), firmTags()]);
  if (!can(session, "clients_edit")) return <NotAllowed who="someone allowed to add and edit clients" />;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Client tags</h1>
        <p className="text-sm text-muted-foreground">
          Make your list of tags here, e.g. ITR only or Family returns. Then tick them on a client&apos;s Edit page, or tick many
          clients on the{" "}
          <Link href="/clients" className="underline">
            Clients
          </Link>{" "}
          page and use Add tag.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Add tags</CardTitle>
          <CardDescription>Type one tag, or several separated by commas.</CardDescription>
        </CardHeader>
        <CardContent>
          <AddTagsForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your tags ({tags.length})</CardTitle>
          <CardDescription>Renaming or removing a tag changes every client that has it.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {tags.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">No tags yet. Add your first ones above.</p>
          ) : (
            <ul className="divide-y border-t">
              {tags.map((t) => (
                <TagRow key={t.id} id={t.id} name={t.tag} clients={t.clients} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
