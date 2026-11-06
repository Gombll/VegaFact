import nodemailer from 'nodemailer';
import { AppError } from './core.ts';

export type MailMessage = { to: string; subject: string; text: string };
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
  await transport.sendMail({ from: process.env.MAIL_FROM, to: message.to, subject: message.subject, text: message.text });
}
