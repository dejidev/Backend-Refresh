// Email content lives here so the controllers stay short.
// Each function returns { subject, text, html } for sendEmail().

const APP_NAME = 'Backend Refresh';

const layout = (title, bodyHtml) => `
  <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #222;">
    <h2 style="margin-top: 0;">${title}</h2>
    ${bodyHtml}
    <p style="color: #888; font-size: 12px; margin-top: 32px;">${APP_NAME}</p>
  </div>`;

const button = (url, label) => `
  <p style="margin: 24px 0;">
    <a href="${url}" style="background: #2563eb; color: #fff; padding: 12px 20px; border-radius: 6px; text-decoration: none; display: inline-block;">${label}</a>
  </p>
  <p style="font-size: 13px; color: #555;">Or paste this link into your browser:<br><a href="${url}">${url}</a></p>`;

const verificationEmail = ({ name, url }) => ({
  subject: `Verify your email for ${APP_NAME}`,
  text:
    `Hi${name ? ` ${name}` : ''},\n\n` +
    `Please confirm your email address by opening this link (valid for 24 hours):\n${url}\n\n` +
    `If you didn't create an account, you can ignore this email.`,
  html: layout(
    'Confirm your email',
    `<p>Hi${name ? ` ${name}` : ''},</p>
     <p>Thanks for signing up! Please confirm your email address. This link is valid for 24 hours.</p>
     ${button(url, 'Verify email')}
     <p style="font-size: 13px; color: #555;">If you didn't create an account, you can ignore this email.</p>`
  ),
});

const passwordResetEmail = ({ url }) => ({
  subject: 'Reset your password',
  text:
    `You requested a password reset.\n\n` +
    `Use this link to set a new password (valid for 15 minutes):\n${url}\n\n` +
    `If you didn't request this, you can ignore this email.`,
  html: layout(
    'Reset your password',
    `<p>You requested a password reset. This link is valid for 15 minutes.</p>
     ${button(url, 'Set a new password')}
     <p style="font-size: 13px; color: #555;">If you didn't request this, you can ignore this email.</p>`
  ),
});

export { verificationEmail, passwordResetEmail };
