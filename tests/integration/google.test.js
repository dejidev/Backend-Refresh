// Sign in with Google: sign-up, login, linking to existing accounts, and how it fits
// with passwords. Google is replaced by a fake: a credential "fake|<googleId>|<email>|<name>"
// is accepted, anything else is rejected.
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/googleAuth.js', async (importOriginal) => {
  const { GoogleAuthError } = await importOriginal();
  return {
    GoogleAuthError,
    verifyGoogleCredential: async (credential) => {
      const [kind, googleId, email, name] = credential.split('|');
      if (kind !== 'fake') throw new GoogleAuthError('Google sign-in failed. Please try again');
      return { googleId, email, name: name || null };
    },
  };
});

const { api, cleanup, createUser, PASSWORD, testEmail, tokenFromEmail } = await import('../helpers.js');

afterAll(cleanup);

let nextGoogleId = Date.now();
const googleLogin = (email, name = 'Gee') => api().post('/auth/google').send({ credential: `fake|g-${nextGoogleId++}|${email}|${name}` });
const googleLoginAs = (googleId, email) => api().post('/auth/google').send({ credential: `fake|${googleId}|${email}|Gee` });
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

describe('POST /auth/google', () => {
  it('rejects a missing or invalid credential', async () => {
    expect((await api().post('/auth/google').send({})).status).toBe(400);
    const res = await api().post('/auth/google').send({ credential: 'not-a-real-token' });
    expect(res.status).toBe(401);
  });

  it('creates a verified account with no password, then logs the same person in', async () => {
    const email = testEmail('google');
    const googleId = `g-${nextGoogleId++}`;

    const first = await googleLoginAs(googleId, email);
    expect(first.status).toBe(201);
    expect(first.body.user).toMatchObject({ email, isEmailVerified: true, hasPassword: false, googleLinked: true, role: 'USER' });
    expect(first.body.token).toBeTruthy();
    expect(first.headers['set-cookie'][0]).toMatch(/^jwt=/);

    const again = await googleLoginAs(googleId, email);
    expect(again.status).toBe(200);
    expect(again.body.user.id).toBe(first.body.user.id);

    const me = await api().get('/auth/me').set(bearer(again.body.token));
    expect(me.body.user).toMatchObject({ hasPassword: false, googleLinked: true });
    expect(me.body.user.password).toBeUndefined();
  });

  it('Google users can comment straight away (already verified)', async () => {
    const res = await googleLogin(testEmail('google'));
    const me = await api().put('/movies/not-a-movie/me').set(bearer(res.body.token)).send({ watched: true });
    expect(me.status).toBe(404); // got past the "verify your email" check (403) to the movie lookup
  });
});

describe('Google-only accounts and passwords', () => {
  it('password login explains to use Google', async () => {
    const email = testEmail('google');
    await googleLogin(email);
    const res = await api().post('/auth/login').send({ email, password: 'whatever123' });
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/Google sign-in/);
  });

  it('change-password asks them to use "Forgot password" instead', async () => {
    const { body } = await googleLogin(testEmail('google'));
    const res = await api().patch('/auth/change-password').set(bearer(body.token)).send({ currentPassword: 'x', newPassword: 'brandnew12345' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Forgot password/);
  });

  it('"Forgot password" adds a password; then both ways work', async () => {
    const email = testEmail('google');
    const googleId = `g-${nextGoogleId++}`;
    await googleLoginAs(googleId, email);

    await api().post('/auth/forgot-password').send({ email });
    const reset = await api().post(`/auth/reset-password/${tokenFromEmail(email, 'reset-password')}`).send({ password: 'addedpass123' });
    expect(reset.body.user).toMatchObject({ hasPassword: true, googleLinked: true });

    expect((await api().post('/auth/login').send({ email, password: 'addedpass123' })).status).toBe(200);
    expect((await googleLoginAs(googleId, email)).status).toBe(200);
  });
});

describe('linking Google to an existing account', () => {
  it('a verified password account keeps its password and gains Google', async () => {
    const user = await createUser({ verified: true });
    const res = await googleLogin(user.email);

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: user.id, hasPassword: true, googleLinked: true });
    expect((await api().post('/auth/login').send({ email: user.email, password: PASSWORD })).status).toBe(200);
    expect((await api().get('/auth/me').set(user.auth)).status).toBe(200); // still logged in elsewhere
  });

  it('an UNverified account is taken over safely: its password and old sessions stop working', async () => {
    // Someone registered this email with a password but never proved they own it.
    // The real owner then signs in with Google.
    const squatter = await createUser({ verified: false });
    await new Promise((resolve) => setTimeout(resolve, 2000)); // token times are in whole seconds

    const res = await googleLogin(squatter.email);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: squatter.id, isEmailVerified: true, hasPassword: false, googleLinked: true });

    expect((await api().post('/auth/login').send({ email: squatter.email, password: PASSWORD })).status).toBe(401);
    expect((await api().get('/auth/me').set(squatter.auth)).status).toBe(401);
    expect((await api().get('/auth/me').set(bearer(res.body.token))).status).toBe(200);
  });

  it('registering with a password when a Google account exists -> 409', async () => {
    const email = testEmail('google');
    await googleLogin(email);
    expect((await api().post('/auth/register').send({ email, password: PASSWORD })).status).toBe(409);
  });
});

describe('dev test page', () => {
  it('serves the Google button page with headers that let Google load', async () => {
    // Don't depend on the local .env: CI has no GOOGLE_CLIENT_ID
    vi.stubEnv('GOOGLE_CLIENT_ID', 'test-client-id.apps.googleusercontent.com');
    const res = await api().get('/dev/google-login');
    expect(res.status).toBe(200);
    expect(res.text).toContain('accounts.google.com/gsi/client');
    expect(res.headers['content-security-policy']).toContain('https://accounts.google.com/gsi/client');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
    vi.unstubAllEnvs();
  });
});
