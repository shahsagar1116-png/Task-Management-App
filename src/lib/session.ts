import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AppUser, Role } from "@/lib/roles";

export type Session = {
  user: AppUser;
  firmName: string;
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

  // One query for the user and their firm name, instead of two in a row.
  const { data: row } = await supabase
    .from("users")
    .select("id, firm_id, name, email, mobile, role, active, created_at, firms(name)")
    .eq("id", userId)
    .eq("is_deleted", false)
    .maybeSingle<AppUser & { firms: { name: string } | null }>();
  if (!row || !row.active) return null;

  const { firms, ...user } = row;
  return { user, firmName: firms?.name ?? "" };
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
