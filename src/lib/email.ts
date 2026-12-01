import nodemailer from "nodemailer";

export async function sendMail(to: string, subject: string, text: string) {
  const host = process.env.SMTP_HOST;
  if (!host) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[DevSphere mail preview] ${subject}\n${text}`);
    }
    return false;
  }
  const transport = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  await transport.sendMail({
    from: process.env.SMTP_FROM || "DevSphere <no-reply@devsphere.local>",
    to,
    subject,
    text,
  });
  return true;
}

export function mailFallbackEnabled() {
  return !process.env.SMTP_HOST && process.env.NODE_ENV !== "production";
}
