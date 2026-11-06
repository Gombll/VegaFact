import nodemailer from 'nodemailer';
import { AppError } from './core.ts';

export type MailAttachment = { filename: string; content: Uint8Array; contentType: string };
export type MailMessage = { to: string; subject: string; text: string; replyTo?: string; fromName?: string; attachments?: MailAttachment[] };
type Sender = (message: MailMessage) => Promise<void>;

let override: Sender | null = null;
/** Tests capture outgoing mail instead of sending it. */
export function setMailSender(sender: Sender | null) { override = sender; }

/** SMTP_URL (smtps://, or smtp:// with mandatory STARTTLS: user:password@host:port) and MAIL_FROM configure outgoing mail. */
function smtpUrl() {
  const raw = process.env.SMTP_URL;
  if (!raw || !process.env.MAIL_FROM) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  return url.protocol === 'smtp:' || url.protocol === 'smtps:' ? raw : null;
}

export const mailConfigured = () => !!override || !!smtpUrl();

export async function sendMail(message: MailMessage) {
  if (override) return override(message);
  const url = smtpUrl();
  if (!url) throw new AppError('El envío de correo no está configurado en el servidor.', 503);
  // smtp:// upgrades with STARTTLS only when the server offers it, so a stripped offer would
  // send the credentials and the reset link in clear text: require it (loopback relays aside).
  // Connection options go in the first argument; the second one holds message defaults.
  const { protocol, hostname } = new URL(url);
  const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(hostname);
  const transport = nodemailer.createTransport(protocol === 'smtp:' && !loopback ? { url, requireTLS: true } : url);
  // The sender stays the server's address (SPF/DKIM); a company name and reply address personalise it.
  const from = message.fromName ? { name: message.fromName.replace(/[\r\n"<>]/g, ' ').slice(0, 80), address: String(process.env.MAIL_FROM).replace(/^.*<([^>]+)>.*$/, '$1') } : process.env.MAIL_FROM;
  await transport.sendMail({
    from, to: message.to, subject: message.subject, text: message.text,
    ...(message.replyTo ? { replyTo: message.replyTo } : {}),
    ...(message.attachments?.length ? { attachments: message.attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content), contentType: a.contentType })) } : {}),
  });
}
