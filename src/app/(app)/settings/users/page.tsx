import { TableScroll } from "@/components/ui/table-scroll";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLES, ROLE_LABELS, type AppUser } from "@/lib/roles";
import { formatDate } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { Select } from "@/components/ui/input";
import { NotAllowed } from "../../not-allowed";
import { UserRow } from "./user-row";
import { AddUserForm } from "./add-user-form";
import { RoleAccessTable } from "./role-access-table";
import { roleTicks } from "@/lib/permissions";
import { changeRole, setActive } from "./actions";

export const metadata = { title: "Users" };

export default async function UsersPage() {
  const supabase = await createClient();
  const [session, { data: users, error }, { data: saved, error: permError }] = await Promise.all([
    requireSession(),
    supabase
      .from("users")
      .select("id, firm_id, name, email, mobile, role, active, created_at")
      .eq("is_deleted", false)
      .order("active", { ascending: false })
      .order("name")
      .returns<AppUser[]>(),
    supabase
      .from("role_permissions")
      .select("role, permission, allowed")
      .eq("is_deleted", false)
      .returns<{ role: string; permission: string; allowed: boolean }[]>(),
  ]);
  if (session.user.role !== "partner") return <NotAllowed who="a partner" />;
  const ticks = {
    partner: roleTicks("partner", saved ?? []),
    manager: roleTicks("manager", saved ?? []),
    staff: roleTicks("staff", saved ?? []),
  };

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Users</h1>

      <Card>
        <CardHeader>
          <CardTitle>Add a user</CardTitle>
          <CardDescription>
            There is no public sign-up. Only a partner creates logins here.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AddUserForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Team</CardTitle>
          <CardDescription>
            Click Edit to change a name or mobile number. Deactivating a user blocks their login. Their history stays in the records.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && <p className="text-sm text-destructive">Could not load users: {error.message}</p>}
          <TableScroll>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-medium">Name</th>
                <th className="py-2 pr-4 font-medium">Email</th>
                <th className="py-2 pr-4 font-medium">Mobile</th>
                <th className="py-2 pr-4 font-medium">Role</th>
                <th className="py-2 pr-4 font-medium">Added on</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(users ?? []).map((u) => {
                const isSelf = u.id === session.user.id;
                return (
                  <UserRow
                    key={u.id}
                    user={{ id: u.id, name: u.name, email: u.email, mobile: u.mobile, active: u.active }}
                    isSelf={isSelf}
                    columns={6}
                  >
                    <td className="py-2 pr-4">{u.email}</td>
                    <td className="py-2 pr-4">{u.mobile}</td>
                    <td className="py-2 pr-4">
                      {isSelf ? (
                        ROLE_LABELS[u.role]
                      ) : (
                        <form action={changeRole} className="flex gap-2">
                          <input type="hidden" name="id" value={u.id} />
                          <Select name="role" defaultValue={u.role} className="h-8 w-28">
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </Select>
                          <SubmitButton size="sm" variant="outline" pendingText="Saving…">
                            Save
                          </SubmitButton>
                        </form>
                      )}
                    </td>
                    <td className="py-2 pr-4">{formatDate(u.created_at)}</td>
                    <td className="py-2">
                      {isSelf ? (
                        "Active"
                      ) : (
                        <form action={setActive} className="flex items-center gap-2">
                          <input type="hidden" name="id" value={u.id} />
                          <input type="hidden" name="active" value={String(!u.active)} />
                          <span>{u.active ? "Active" : "Inactive"}</span>
                          <SubmitButton size="sm" variant={u.active ? "outline" : "default"} pendingText="Saving…">
                            {u.active ? "Deactivate" : "Reactivate"}
                          </SubmitButton>
                        </form>
                      )}
                    </td>
                  </UserRow>
                );
              })}
            </tbody>
          </table>
          </TableScroll>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What each role can do</CardTitle>
          <CardDescription>
            Click a switch to allow or block something for everyone with that role. It takes effect at once, and
            the database enforces it, not just the screens. A partner can always do everything. To change one
            person&apos;s role, use the Team list above.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {permError && (
            <p className="mb-3 text-sm text-destructive">
              The switches need the latest database update (0013_role_permissions.sql). Showing the starting rules.
            </p>
          )}
          <RoleAccessTable ticks={ticks} editable={!permError} />
        </CardContent>
      </Card>
    </div>
  );
}
