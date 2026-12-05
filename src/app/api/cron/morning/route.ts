import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIst } from "@/lib/compliance";
import { sendMorningEmails } from "@/lib/morning-send";
import { siteOrigin } from "@/lib/origin";

// The 8 AM IST emails (spec N1, N2). Vercel Cron calls this address (see
// vercel.json, 02:30 UTC) with "Authorization: Bearer <CRON_SECRET>".
// Each person gets at most one email of each kind a day, however often
// this runs (morning_email_log).
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const result = await sendMorningEmails(createAdminClient(), { today: todayIst(), appUrl: await siteOrigin() });
  return NextResponse.json({ ok: !result.error, ...result }, { status: result.error ? 500 : 200 });
}
