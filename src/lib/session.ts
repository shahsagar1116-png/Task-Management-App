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
  /** How many unread in-app notices they have. */
  unread: number;
};

type Context = { user: AppUser; firm_name: string | null; perms: unknown[]; unread: number } | null;

/** The signed-in person's id from the login token (checked locally, no database call). */
export const getUserId = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  // getClaims checks the login token's signature locally (no call to Supabase Auth
  // on every page), unlike getUser.
  const { data } = await supabase.auth.getClaims();
  return (data?.claims?.sub as string | undefined) ?? null;
});

function toSession(user: AppUser, firmName: string, permList: unknown[] | null, unread: number): Session {
  // If the database is older than the permission settings, fall back to the
  // starting rules for the role.
  const perms = new Set<Permission>(
    user.role === "partner"
      ? PERMISSIONS
      : permList === null
        ? PERMISSIONS.filter((p) => defaultPermission(user.role, p))
        : permList.filter(isPermission),
  );
  return { user, firmName, perms, unread };
}

// The signed-in user's row from public.users, or null if not signed in or not
// set up / deactivated in the app.
export const getSession = cache(async (): Promise<Session | null> => {
  const userId = await getUserId();
  if (!userId) return null;
  const supabase = await createClient();

  // One request for the person, firm name, permissions and unread notices
  // (app_context in 0019_page_data.sql). The users row confirms the person is
  // set up and active.
  const { data, error } = await supabase.rpc("app_context");
  if (!error) {
    const ctx = data as Context;
    if (!ctx || !ctx.user.active) return null;
    return toSession(ctx.user, ctx.firm_name ?? "", ctx.perms ?? [], Number(ctx.unread) || 0);
  }

  // Database not updated yet: the separate requests used before.
  const [{ data: row }, { data: permList, error: permError }, { count }] = await Promise.all([
    supabase
      .from("users")
      .select("id, firm_id, name, email, mobile, role, active, created_at, firms(name)")
      .eq("id", userId)
      .eq("is_deleted", false)
      .maybeSingle<AppUser & { firms: { name: string } | null }>(),
    supabase.rpc("my_permissions"),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("is_deleted", false).is("read_at", null),
  ]);
  if (!row || !row.active) return null;
  const { firms, ...user } = row;
  return toSession(user, firms?.name ?? "", permError ? null : ((permList as unknown[] | null) ?? []), count ?? 0);
});

/**
 * A stand-in for the session, made from the login token alone, so a page can
 * start its main query at the same time as the login check instead of after
 * it. It allows everything: compare what it produced with the real session
 * (and redo the query if they differ). Row Level Security still applies.
 */
export async function provisionalSession(): Promise<Session | null> {
  const userId = await getUserId();
  if (!userId) return null;
  const user: AppUser = { id: userId, firm_id: "", name: "", email: "", mobile: null, role: "partner", active: true, created_at: "" };
  return { user, firmName: "", perms: new Set(PERMISSIONS), unread: 0 };
}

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
