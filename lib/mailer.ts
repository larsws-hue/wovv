import "server-only";
import nodemailer from "nodemailer";

/** Sender varsler fra portalens egen epostkonto (samme som innboksen). */
export async function sendAlert(to: string, subject: string, text: string) {
  const user = process.env.WOVV_IMAP_USER, pass = process.env.WOVV_IMAP_PASSWORD;
  if (!user || !pass) throw new Error("Ingen epostkonto er satt opp for varsler.");
  const t = nodemailer.createTransport({ host: process.env.WOVV_SMTP_HOST || "smtp.hostinger.com", port: Number(process.env.WOVV_SMTP_PORT || 465), secure: true, auth: { user, pass } });
  await t.sendMail({ from: `"Wovv-portalen" <${user}>`, to, subject, text });
}
