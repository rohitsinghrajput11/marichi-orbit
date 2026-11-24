import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | null = null;

export const emailDriver = () => (process.env.EMAIL_DRIVER === "smtp" ? "smtp" : "log");

function getTransporter() {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });
  return transporter;
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function toHtml(subject: string, body: string) {
  const html = escapeHtml(body)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
    .replace(/\n/g, "<br/>");
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222"><h2 style="color:#e8453c">${escapeHtml(subject)}</h2><p>${html}</p><p style="color:#888;font-size:12px">Marichi Orbit</p></div>`;
}

export type Attachment = { filename: string; content: Buffer; contentType?: string };

export async function deliverEmail(to: string, subject: string, body = "", attachments?: Attachment[], options: { replyTo?: string } = {}) {
  if (emailDriver() === "log") {
    if (process.env.NODE_ENV !== "test") console.log(`[email:dev] to=${to} subject="${subject}"${attachments?.length ? ` attachments=${attachments.map((a) => a.filename).join(",")}` : ""}\n${body}`);
    return "logged" as const;
  }
  try {
    await getTransporter().sendMail({
      from: process.env.EMAIL_FROM ?? "Marichi Orbit <no-reply@marichilabs.com>",
      to,
      subject,
      text: body,
      html: toHtml(subject, body),
      attachments,
      replyTo: options.replyTo,
    });
    return "sent" as const;
  } catch (err) {
    console.error(`Email to ${to} failed`, err);
    return "failed" as const;
  }
}
