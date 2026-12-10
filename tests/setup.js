// Runs before every test file.
import 'dotenv/config';
import { vi } from 'vitest';

process.env.NODE_ENV = 'test';

// Use a separate test database if there is one (recommended: a Neon "test" branch).
// Otherwise tests use DATABASE_URL, but only touch their own data and delete it afterwards.
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
process.env.JWT_SECRET ||= 'test-only-secret';

// Never send real emails from tests. Every "sent" email is kept in globalThis.sentEmails,
// so tests can read the verification / reset links out of them.
globalThis.sentEmails = [];
vi.mock('../src/utils/sendEmail.js', () => ({
  sendEmail: async (email) => {
    globalThis.sentEmails.push(email);
  },
}));
