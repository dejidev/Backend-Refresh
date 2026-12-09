import nodemailer from 'nodemailer';
import { Resend } from 'resend';

// Picks how to send email, in this order:
//   1. RESEND_API_KEY set  -> Resend
//   2. SMTP_HOST set       -> any SMTP server (Gmail, Brevo, Mailtrap, ...)
//   3. neither             -> print the email in the terminal (handy for local testing)

let resendClient;
let smtpTransporter;

const getFrom = () =>
  process.env.EMAIL_FROM ||
  (process.env.RESEND_API_KEY ? 'Backend Refresh <onboarding@resend.dev>' : process.env.SMTP_USER);

const sendWithResend = async ({ to, subject, text, html }) => {
  resendClient ??= new Resend(process.env.RESEND_API_KEY);

  // The Resend SDK returns errors instead of throwing them
  const { data, error } = await resendClient.emails.send({ from: getFrom(), to, subject, text, html });
  if (error) {
    throw new Error(`Resend: ${error.message}`);
  }
  return data;
};

const sendWithSmtp = async ({ to, subject, text, html }) => {
  smtpTransporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });

  return smtpTransporter.sendMail({ from: getFrom(), to, subject, text, html });
};

const sendEmail = async (email) => {
  if (process.env.RESEND_API_KEY) return sendWithResend(email);
  if (process.env.SMTP_HOST) return sendWithSmtp(email);

  console.log('--- Email (no email service configured, logging instead) ---');
  console.log(`To: ${email.to}\nSubject: ${email.subject}\n\n${email.text}`);
  console.log('------------------------------------------------------------');
};

export { sendEmail };
