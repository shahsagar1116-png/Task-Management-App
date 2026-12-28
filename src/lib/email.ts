import "server-only";
import nodemailer from "nodemailer";
import { todayIst } from "@/lib/compliance";
import { testAddress, type EmailAudience } from "@/lib/email-mode";
import { textToHtml } from "@/lib/followups";

// Sends email from the firm's address (spec F3, F7). Set up with environment
// variables, never in code:
//   SMTP_HOST, SMTP_PORT (587 or 465), SMTP_USER, SMTP_PASS   the firm mailbox
//   EMAIL_FROM   optional, e.g. "Sagar B Shah & Associates <office@firm.com>"
//                (defaults to SMTP_USER)
//   EMAIL_TEST_TO  optional. While set, every email goes to this address
//                instead of the real receiver, whose address is shown in the
//                subject, so testing never reaches a real client.
//   EMAIL_TEAM_LIVE_FROM  optional date (YYYY-MM-DD). From that day the team's
//                8 AM emails go to each person even while EMAIL_TEST_TO is
//                set; client emails stay in test mode until it is removed.

export function emailConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

/** The test address emails to this kind of receiver go to today, or null when they are live. */
export function emailTestMode(audience: EmailAudience): string | null {
  return testAddress(audience, {
    testTo: process.env.EMAIL_TEST_TO,
    teamLiveFrom: process.env.EMAIL_TEAM_LIVE_FROM,
    today: todayIst(),
  });
}

let transport: nodemailer.Transporter | null = null;
function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 20_000,
    });
  }
  return transport;
}

export type SendResult = { ok: true; sentTo: string } | { ok: false; error: string };

export async function sendEmail(opts: {
  /** Who the email is for; decides whether test mode applies. */
  audience: EmailAudience;
  to: string;
  subject: string;
  text: string;
  /** A designed HTML version; when left out, the text is turned into simple HTML. */
  html?: string;
  replyTo?: string | null;
  fromName?: string | null;
}): Promise<SendResult> {
  if (!emailConfigured()) return { ok: false, error: "Email sending is not set up yet." };
  const testTo = emailTestMode(opts.audience);
  const to = testTo ?? opts.to;
  const subject = testTo ? `[TEST – would go to ${opts.to}] ${opts.subject}` : opts.subject;
  const user = process.env.SMTP_USER!;
  const from = process.env.EMAIL_FROM?.trim() || (opts.fromName ? { name: opts.fromName, address: user } : user);
  try {
    await getTransport().sendMail({
      from,
      to,
      subject,
      text: opts.text,
      html: opts.html ?? textToHtml(opts.text),
      replyTo: opts.replyTo || undefined,
    });
    return { ok: true, sentTo: to };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("sendEmail failed:", msg);
    return { ok: false, error: `The email could not be sent (${msg.slice(0, 200)}).` };
  }
}
