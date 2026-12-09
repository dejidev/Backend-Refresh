import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const COOKIE_NAME = 'jwt';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // keep in sync with JWT_EXPIRES_IN

const getSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return secret;
};

const signToken = (userId) =>
  jwt.sign({ id: userId }, getSecret(), { expiresIn: JWT_EXPIRES_IN });

const verifyToken = (token) => jwt.verify(token, getSecret());

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
};

// Signs a JWT, sets it as an httpOnly cookie, and returns it (for clients that use the Authorization header)
const issueAuthToken = (res, userId) => {
  const token = signToken(userId);
  res.cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: COOKIE_MAX_AGE_MS });
  return token;
};

const clearAuthCookie = (res) => {
  res.clearCookie(COOKIE_NAME, cookieOptions);
};

// One-time tokens sent by email (password reset, email verification).
// The raw token goes in the email link; only its hash is stored in the database,
// so a database leak doesn't expose usable links.
const createEmailToken = () => {
  const rawToken = crypto.randomBytes(32).toString('hex');
  return { rawToken, hashedToken: hashEmailToken(rawToken) };
};

const hashEmailToken = (rawToken) =>
  crypto.createHash('sha256').update(rawToken).digest('hex');

export {
  COOKIE_NAME,
  issueAuthToken,
  clearAuthCookie,
  verifyToken,
  createEmailToken,
  hashEmailToken,
};
