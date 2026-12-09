import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AppUser, Role } from "@/lib/roles";
import { defaultPermission, isPermission, PERMISSIONS, type Permission } from "@/lib/permissions";

export type Session = {
  user: AppUser;
  firmName: string;
  /** What this person may do, from the role ticks on the Users page. */
  perms: Set<Permission>;
};

// The signed-in user's row from public.users, or null if not signed in or not
// set up / deactivated in the app.
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createClient();
  // getClaims checks the login token's signature locally (no call to Supabase Auth
  // on every page), unlike getUser. The users row below still confirms the person
  // is set up and active.
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) return null;

  // The user with their firm name, and their permissions, at the same time.
  const [{ data: row }, { data: permList, error: permError }] = await Promise.all([
    supabase
      .from("users")
      .select("id, firm_id, name, email, mobile, role, active, created_at, firms(name)")
      .eq("id", userId)
      .eq("is_deleted", false)
      .maybeSingle<AppUser & { firms: { name: string } | null }>(),
    supabase.rpc("my_permissions"),
  ]);
  if (!row || !row.active) return null;

  const { firms, ...user } = row;
  // If the database is older than the permission settings, fall back to the
  // starting rules for the role.
  const perms = new Set<Permission>(
    user.role === "partner"
      ? PERMISSIONS
      : permError
        ? PERMISSIONS.filter((p) => defaultPermission(user.role, p))
        : ((permList as unknown[] | null) ?? []).filter(isPermission),
  );
  return { user, firmName: firms?.name ?? "", perms };
});

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/auth/signout?reason=inactive");
  return session;
}

/** True when the signed-in user has one of the given roles. */
export function hasRole(session: Session, roles: Role[]): boolean {
  return roles.includes(session.user.role);
}

/** True when the signed-in user may do this (partner: always). */
export function can(session: Session, perm: Permission): boolean {
  return session.perms.has(perm);
}
