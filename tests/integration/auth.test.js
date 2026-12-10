// Accounts: register, verify email, login, passwords
import { afterAll, describe, expect, it } from 'vitest';
import { api, cleanup, createUser, PASSWORD, prisma, testEmail, tokenFromEmail } from '../helpers.js';

afterAll(cleanup);

describe('register', () => {
  it('creates a USER, logs in, and emails a verification link', async () => {
    const email = testEmail('reg');
    const res = await api().post('/auth/register').send({ name: 'Ada', email, password: PASSWORD, role: 'ADMIN' });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user).toMatchObject({ email, name: 'Ada', role: 'USER', isEmailVerified: false });
    expect(res.body.user.password).toBeUndefined();
    expect(res.headers['set-cookie'][0]).toMatch(/^jwt=.*HttpOnly/);
    expect(tokenFromEmail(email, 'verify-email')).toMatch(/^[a-f0-9]{64}$/);
  });

  it('409 when the email is taken (any capitalisation)', async () => {
    const { email } = await createUser();
    const res = await api().post('/auth/register').send({ email: email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(409);
  });

  it('400 with field errors for bad input', async () => {
    const res = await api().post('/auth/register').send({ email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e) => e.field).sort()).toEqual(['email', 'password']);
  });
});

describe('email verification', () => {
  it('verifies with the emailed link, only once', async () => {
    const email = testEmail('verify');
    await api().post('/auth/register').send({ email, password: PASSWORD });
    const token = tokenFromEmail(email, 'verify-email');

    const res = await api().get(`/auth/verify-email/${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.isEmailVerified).toBe(true);

    expect((await api().get(`/auth/verify-email/${token}`)).status).toBe(400);
  });

  it('rejects made-up tokens', async () => {
    expect((await api().get('/auth/verify-email/abc123')).status).toBe(400);
  });

  it('resend: works when unverified, 400 when already verified', async () => {
    const unverified = await createUser({ verified: false });
    expect((await api().post('/auth/resend-verification').set(unverified.auth)).status).toBe(200);

    const verified = await createUser();
    expect((await api().post('/auth/resend-verification').set(verified.auth)).status).toBe(400);
  });
});

describe('login & me', () => {
  it('logs in with the right password only', async () => {
    const { email } = await createUser();
    expect((await api().post('/auth/login').send({ email, password: 'wrong-password' })).status).toBe(401);
    expect((await api().post('/auth/login').send({ email: testEmail('nobody'), password: PASSWORD })).status).toBe(401);

    const res = await api().post('/auth/login').send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
  });

  it('GET /auth/me with a Bearer token or the cookie', async () => {
    const user = await createUser();
    expect((await api().get('/auth/me').set(user.auth)).body.user.email).toBe(user.email);
    expect((await api().get('/auth/me').set('Cookie', `jwt=${user.token}`)).status).toBe(200);
    expect((await api().get('/auth/me')).status).toBe(401);
    expect((await api().get('/auth/me').set('Authorization', 'Bearer garbage')).status).toBe(401);
  });

  it('logout clears the cookie', async () => {
    const res = await api().post('/auth/logout');
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'][0]).toMatch(/^jwt=;/);
  });
});

describe('passwords', () => {
  it('change password: needs the current one, and old tokens stop working', async () => {
    const user = await createUser();
    // Token times are in whole seconds; wait so the old token is clearly older than the change
    await new Promise((resolve) => setTimeout(resolve, 2000));

    const wrong = await api().patch('/auth/change-password').set(user.auth).send({ currentPassword: 'nope-nope', newPassword: 'brandnew12345' });
    expect(wrong.status).toBe(401);

    const res = await api().patch('/auth/change-password').set(user.auth).send({ currentPassword: PASSWORD, newPassword: 'brandnew12345' });
    expect(res.status).toBe(200);

    expect((await api().get('/auth/me').set(user.auth)).status).toBe(401); // old token
    expect((await api().get('/auth/me').set('Authorization', `Bearer ${res.body.token}`)).status).toBe(200);
    expect((await api().post('/auth/login').send({ email: user.email, password: 'brandnew12345' })).status).toBe(200);
  });

  it('forgot + reset: same answer for unknown emails, link works once', async () => {
    const user = await createUser({ verified: false });

    const unknown = await api().post('/auth/forgot-password').send({ email: testEmail('ghost') });
    const known = await api().post('/auth/forgot-password').send({ email: user.email });
    expect(unknown.body).toEqual(known.body);

    const token = tokenFromEmail(user.email, 'reset-password');
    const res = await api().post(`/auth/reset-password/${token}`).send({ password: 'resetpass123' });
    expect(res.status).toBe(200);
    expect(res.body.user.isEmailVerified).toBe(true); // the email link proved they own the address

    expect((await api().post(`/auth/reset-password/${token}`).send({ password: 'again12345' })).status).toBe(400);
    expect((await api().post('/auth/login').send({ email: user.email, password: 'resetpass123' })).status).toBe(200);
  });

  it('never stores passwords or email tokens in plain text', async () => {
    const user = await createUser({ verified: false });
    await api().post('/auth/forgot-password').send({ email: user.email });
    const row = await prisma.user.findUnique({ where: { email: user.email } });

    expect(row.password).toMatch(/^\$2[aby]\$12\$/); // bcrypt, 12 rounds
    expect(row.passwordResetToken).not.toBe(tokenFromEmail(user.email, 'reset-password'));
  });
});
