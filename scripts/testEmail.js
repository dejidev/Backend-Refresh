// Sends one test email, to check your email settings in .env.
//
//   npm run test-email -- you@example.com
//
// With Resend's free plan (no domain of your own), only your Resend account email works.
import 'dotenv/config';
import { sendEmail } from '../src/utils/sendEmail.js';

const service = process.env.RESEND_API_KEY
  ? 'Resend'
  : process.env.SMTP_HOST
    ? `SMTP (${process.env.SMTP_HOST})`
    : 'none (the email will just be printed here)';

const to = process.argv[2];
if (!to) {
  console.error('Usage: npm run test-email -- <email>');
  process.exit(1);
}

console.log(`Email service: ${service}`);
console.log(`Sending a test email to ${to} ...`);

try {
  await sendEmail({
    to,
    subject: 'Backend Refresh: test email',
    text: 'If you can read this, your email settings work.',
    html: '<p>If you can read this, your email settings <strong>work</strong>.</p>',
  });
  console.log('Sent. Check the inbox (and the Spam folder).');
} catch (error) {
  console.error(`Failed: ${error.message}`);
  process.exitCode = 1;
}
