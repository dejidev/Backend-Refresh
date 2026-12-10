// Shared helpers for the integration tests.
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/config/db.js';

export { prisma };

// Supertest sends requests straight to the app, no running server needed
export const api = () => request(app);

export const PASSWORD = 'supersecret123';

// Every test user's email starts with "vitest-", so cleanup can find them all
const runId = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
let counter = 0;
export const testEmail = (label = 'user') => `vitest-${label}-${runId}-${++counter}@example.com`;

// Registers a user through the API, then adjusts it directly in the database.
// Returns { id, email, token, auth } where auth is the header to send.
export const createUser = async ({ name = 'Tester', verified = true, role = 'USER' } = {}) => {
  const email = testEmail(name.toLowerCase());
  const res = await api().post('/auth/register').send({ name, email, password: PASSWORD });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);

  await prisma.user.update({ where: { email }, data: { isEmailVerified: verified, role } });
  return { id: res.body.user.id, email, token: res.body.token, auth: { Authorization: `Bearer ${res.body.token}` } };
};

// Fake movies use TMDB ids from 2,000,000,000 up (real ones are far lower), so they
// never clash with real movies and tests never need to call TMDB for them.
export const FAKE_TMDB_ID_START = 2_000_000_000;
let nextFakeTmdbId = FAKE_TMDB_ID_START + Math.floor(Math.random() * 100_000_000);
export const createMovie = (data = {}) =>
  prisma.movie.create({
    data: { tmdbId: nextFakeTmdbId++, title: 'Vitest Movie', genres: ['Drama'], detailsFetchedAt: new Date(), ...data },
  });

// Deletes everything tests created. Their comments, likes and activity go too (cascade).
export const cleanup = async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: 'vitest-' } } });
  await prisma.movie.deleteMany({ where: { tmdbId: { gte: FAKE_TMDB_ID_START } } });
};

// The last email "sent" to this address (see tests/setup.js)
export const lastEmailTo = (email) => globalThis.sentEmails.findLast((sent) => sent.to === email);

// Pulls the token out of a link like .../verify-email/<token>
export const tokenFromEmail = (email, path) => {
  const match = lastEmailTo(email)?.text.match(new RegExp(`${path}/([a-f0-9]+)`));
  return match?.[1];
};
