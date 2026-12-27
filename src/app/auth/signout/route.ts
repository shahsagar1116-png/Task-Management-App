import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function signOut(request: NextRequest) {
  const supabase = await createClient();
  // This device only: signing out at the office must not sign out the phone.
  await supabase.auth.signOut({ scope: "local" });
  const target = request.nextUrl.clone();
  target.pathname = "/login";
  target.search = "";
  target.searchParams.set(
    request.nextUrl.searchParams.get("reason") === "inactive" ? "inactive" : "signedout",
    "1",
  );
  return NextResponse.redirect(target, { status: 303 });
}

export const GET = signOut;
export const POST = signOut;
