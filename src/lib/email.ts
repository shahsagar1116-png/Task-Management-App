import "server-only";
import nodemailer from "nodemailer";
import { textToHtml } from "@/lib/followups";

// Sends email from the firm's address (spec F3, F7). Set up with environment
// variables, never in code:
//   SMTP_HOST, SMTP_PORT (587 or 465), SMTP_USER, SMTP_PASS   the firm mailbox
//   EMAIL_FROM   optional, e.g. "Sagar B Shah & Associates <office@firm.com>"
//                (defaults to SMTP_USER)
//   EMAIL_TEST_TO  optional. While set, every email goes to this address
//                instead of the client, with the client's address in the
//                subject, so testing never reaches a real client.

export function emailConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export function emailTestMode(): string | null {
  return process.env.EMAIL_TEST_TO?.trim() || null;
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
  to: string;
  subject: string;
  text: string;
  /** A designed HTML version; when left out, the text is turned into simple HTML. */
  html?: string;
  replyTo?: string | null;
  fromName?: string | null;
}): Promise<SendResult> {
  if (!emailConfigured()) return { ok: false, error: "Email sending is not set up yet." };
  const testTo = emailTestMode();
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
