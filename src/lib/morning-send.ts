import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emailConfigured, sendEmail } from "@/lib/email";
import { morningEmails, type Digest } from "@/lib/morning";

// Sends the 8 AM emails (spec N1, N2) for every firm that has them on.
// Called by the 8 AM job (src/app/api/cron/morning/route.ts) and by the
// partner's "Send now" button, always with the secret-key client.
// morning_email_log keeps one row per person per day, so a second run the
// same day sends nothing new (unless `force`, used by the "Send now" button).

export type MorningResult = { sent: number; failed: number; skipped: number; error: string | null };

export async function sendMorningEmails(
  supabase: SupabaseClient,
  opts: { today: string; appUrl: string; firmId?: string; force?: boolean },
): Promise<MorningResult> {
  const result: MorningResult = { sent: 0, failed: 0, skipped: 0, error: null };
  if (!emailConfigured()) return { ...result, error: "Email sending is not set up yet." };

  let firmsQuery = supabase
    .from("firms")
    .select("id, name, email, morning_emails_enabled")
    .eq("is_deleted", false);
  if (opts.firmId) firmsQuery = firmsQuery.eq("id", opts.firmId);
  else firmsQuery = firmsQuery.eq("morning_emails_enabled", true);
  const { data: firms, error } = await firmsQuery.returns<{ id: string; name: string; email: string | null }[]>();
  if (error) return { ...result, error: error.message };

  for (const firm of firms ?? []) {
    const { data, error: digestError } = await supabase.rpc("morning_digest", { p_firm_id: firm.id, p_today: opts.today });
    if (digestError) return { ...result, error: digestError.message };
    const emails = morningEmails(data as Digest, { firmName: firm.name, appUrl: opts.appUrl });

    for (const m of emails) {
      // Claim today's slot for this person (the "Send now" button always sends).
      const { data: claim, error: claimError } = await supabase
        .from("morning_email_log")
        .upsert(
          { firm_id: firm.id, user_id: m.userId, kind: m.kind, sent_for: opts.today, status: "sending", error: null },
          { onConflict: "user_id,kind,sent_for", ignoreDuplicates: !opts.force },
        )
        .select("id, status");
      if (claimError) return { ...result, error: claimError.message };
      if (!claim?.length) {
        result.skipped++;
        continue;
      }
      const res = await sendEmail({ audience: "team", to: m.to, subject: m.subject, text: m.text, html: m.html, replyTo: firm.email, fromName: firm.name });
      await supabase
        .from("morning_email_log")
        .update(res.ok ? { status: "sent", sent_to: res.sentTo } : { status: "failed", error: res.error })
        .eq("id", claim[0].id);
      if (res.ok) result.sent++;
      else result.failed++;
    }
  }
  return result;
}
