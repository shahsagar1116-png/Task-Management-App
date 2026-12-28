// Test mode for outgoing email, worked out separately for the two kinds of
// receiver, so the team can go live before clients do.

/** "team" = people with a login (8 AM emails); "client" = document requests and reminders. */
export type EmailAudience = "team" | "client";

/**
 * The address that gets the email instead of the real receiver, or null when
 * it goes to the real receiver.
 *   testTo        EMAIL_TEST_TO: while set, emails are redirected to it
 *   teamLiveFrom  EMAIL_TEAM_LIVE_FROM (YYYY-MM-DD): from this day (IST) team
 *                 emails go out for real even though EMAIL_TEST_TO is set
 * A missing or mistyped date keeps test mode on.
 */
export function testAddress(
  audience: EmailAudience,
  opts: { testTo?: string; teamLiveFrom?: string; today: string },
): string | null {
  const testTo = opts.testTo?.trim();
  if (!testTo) return null;
  const from = opts.teamLiveFrom?.trim() ?? "";
  if (audience === "team" && /^\d{4}-\d{2}-\d{2}$/.test(from) && opts.today >= from) return null;
  return testTo;
}
