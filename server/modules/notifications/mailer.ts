const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function toHtml(subject: string, body: string) {
  const isHtml = /<[a-z][\s\S]*>/i.test(body);
  if (isHtml) return body;
  const escaped = escapeHtml(body)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
    .replace(/\n/g, "<br/>");
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222"><h2 style="color:#e8453c">${escapeHtml(subject)}</h2><p>${escaped}</p><p style="color:#888;font-size:12px">Marichi Orbit</p></div>`;
}

export const emailDriver = () => {
  if (process.env.MARICHI_EMAIL_KEY) return "marichi";
  if (process.env.EMAIL_DRIVER === "smtp") return "smtp";
  return "log";
};

export type Attachment = { filename: string; content: Buffer; contentType?: string };

async function sendViaMarichiTalks(to: string, subject: string, html: string) {
  const fromEmail = process.env.EMAIL_FROM_ADDRESS ?? "no-reply@marichipulse.com";
  const fromName = process.env.EMAIL_FROM_NAME ?? "Marichi Orbit";
  const slug = process.env.EMAIL_TEMPLATE_SLUG ?? "marichi-talks-template";
  const res = await fetch("https://api.marichitalks.com/api/email/v1/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.MARICHI_EMAIL_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `orbit-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    },
    body: JSON.stringify({
      from: { email: fromEmail, name: fromName },
      to,
      subject,
      template: { slug },
      values: { subject, body: html },
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Marichi Talks API error ${res.status}: ${text}`);
  }
}

async function sendViaSMTP(to: string, subject: string, body: string, html: string, attachments?: Attachment[], replyTo?: string) {
  const nodemailer = (await import("nodemailer")).default;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });
  await transporter.sendMail({
    from: process.env.EMAIL_FROM ?? "Marichi Orbit <no-reply@marichilabs.com>",
    to, subject, text: body, html, attachments, replyTo,
  });
}

export async function deliverEmail(to: string, subject: string, body = "", attachments?: Attachment[], options: { replyTo?: string } = {}) {
  const driver = emailDriver();
  if (driver === "log") {
    if (process.env.NODE_ENV !== "test") console.log(`[email:dev] to=${to} subject="${subject}"\n${body}`);
    return "logged" as const;
  }
  const html = toHtml(subject, body);
  try {
    if (driver === "marichi") {
      await sendViaMarichiTalks(to, subject, html);
    } else {
      await sendViaSMTP(to, subject, body, html, attachments, options.replyTo);
    }
    return "sent" as const;
  } catch (err) {
    console.error(`Email to ${to} failed`, err);
    return "failed" as const;
  }
}
