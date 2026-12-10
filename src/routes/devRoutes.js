// Development-only helper pages (app.js only mounts this when NODE_ENV isn't "production").
//
// GET /dev/google-login: a "Sign in with Google" button, so Google sign-in can be tried
// before a frontend exists. It sends Google's credential to POST /auth/google and shows the answer.
import express from 'express';

const router = express.Router();

// Google's button needs things our strict security headers (helmet) normally block:
// its script and iframe, a popup that can talk back to this page, and the page's origin.
const allowGoogleSignIn = (req, res, next) => {
  res.set({
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' https://accounts.google.com/gsi/client",
      "frame-src https://accounts.google.com/gsi/",
      "connect-src 'self' https://accounts.google.com/gsi/",
      "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
      "img-src 'self' data: https://*.googleusercontent.com",
    ].join('; '),
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  next();
};

const page = (clientId) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Google sign-in test</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 16px; line-height: 1.5; }
    pre { background: #f4f4f5; padding: 12px; border-radius: 8px; overflow-x: auto; white-space: pre-wrap; word-break: break-all; }
    .muted { color: #666; font-size: 14px; }
  </style>
</head>
<body>
  <h1>Google sign-in test</h1>
  <p class="muted">Development only. Sign in, and the API's answer from <code>POST /auth/google</code> appears below.
  You're then also logged in on this site (cookie), so <a href="/auth/me">/auth/me</a> works in this browser.</p>

  <div id="g_id_onload" data-client_id="${clientId}" data-callback="onGoogleSignIn" data-auto_prompt="false"></div>
  <div class="g_id_signin" data-type="standard" data-text="continue_with"></div>

  <h2>Response</h2>
  <pre id="result">Not signed in yet.</pre>

  <script src="/dev/google-login.js"></script>
  <script src="https://accounts.google.com/gsi/client" async></script>
</body>
</html>`;

// Runs in the browser. Google calls onGoogleSignIn with { credential } after sign-in.
const script = `
window.onGoogleSignIn = async ({ credential }) => {
  const out = document.getElementById('result');
  out.textContent = 'Sending the credential to POST /auth/google ...';
  const res = await fetch('/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ credential }),
  });
  out.textContent = res.status + ' ' + res.statusText + '\\n\\n' + JSON.stringify(await res.json(), null, 2);
};
`;

router.get('/google-login', allowGoogleSignIn, (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return res.status(500).send('Set GOOGLE_CLIENT_ID in .env and restart the server.');
  }
  res.type('html').send(page(clientId));
});

router.get('/google-login.js', (req, res) => {
  res.type('application/javascript').send(script);
});

export default router;
