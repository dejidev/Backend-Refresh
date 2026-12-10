import bcrypt from 'bcrypt';
import { prisma } from '../config/db.js';
import {
  issueAuthToken,
  clearAuthCookie,
  createEmailToken,
  hashEmailToken,
} from '../utils/token.js';
import { sendEmail } from '../utils/sendEmail.js';
import { verificationEmail, passwordResetEmail } from '../utils/emailTemplates.js';
import { verifyGoogleCredential } from '../services/googleAuth.js';

const SALT_ROUNDS = 12;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// Used so login takes the same time whether or not the email exists
const DUMMY_HASH = bcrypt.hashSync('timing-attack-dummy-password', SALT_ROUNDS);

// Fields that are safe to send to the client
const publicUser = (user) => ({
  id: user.id,
  email: user.email,
  name: user.name,
  role: user.role,
  isEmailVerified: user.isEmailVerified,
  createdAt: user.createdAt,
  // Which ways this person can log in, so the frontend shows the right options
  hasPassword: user.password !== null,
  googleLinked: user.googleId !== null,
});

// Base URL for links in emails: the frontend if there is one, otherwise this API
const apiBaseUrl = (req) => `${req.protocol}://${req.get('host')}`;

// Creates a fresh verification token for the user and emails the link.
// Returns true if the email was sent, false if sending failed.
const sendVerificationEmail = async (req, user) => {
  const { rawToken, hashedToken } = createEmailToken();

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerificationToken: hashedToken,
      emailVerificationExpires: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
    },
  });

  // With a frontend, its /verify-email page should call GET /auth/verify-email/:token.
  // Without one, the link goes straight to the API, which verifies on click.
  const url = process.env.CLIENT_URL
    ? `${process.env.CLIENT_URL}/verify-email/${rawToken}`
    : `${apiBaseUrl(req)}/auth/verify-email/${rawToken}`;

  try {
    await sendEmail({ to: user.email, ...verificationEmail({ name: user.name, url }) });
    return true;
  } catch (error) {
    console.error('Failed to send verification email:', error.message);
    return false;
  }
};

// POST /auth/register
const register = async (req, res) => {
  const { name, email, password } = req.body;

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    return res.status(409).json({ message: 'User already exists' });
  }

  const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

  const user = await prisma.user.create({
    data: { name, email, password: hashedPassword },
  });

  // The account is created even if the email fails; the user can ask for a new link
  const emailSent = await sendVerificationEmail(req, user);

  const token = issueAuthToken(res, user.id);
  res.status(201).json({
    message: emailSent
      ? 'Account created. Check your email to verify your address'
      : 'Account created, but the verification email could not be sent. Use /auth/resend-verification to try again',
    user: publicUser(user),
    token,
  });
};

// GET /auth/verify-email/:token
const verifyEmail = async (req, res) => {
  const hashedToken = hashEmailToken(req.params.token);

  const user = await prisma.user.findFirst({
    where: {
      emailVerificationToken: hashedToken,
      emailVerificationExpires: { gt: new Date() },
    },
  });

  if (!user) {
    return res.status(400).json({
      message: 'Verification link is invalid or has expired. Log in and request a new one',
    });
  }

  const verifiedUser = await prisma.user.update({
    where: { id: user.id },
    data: {
      isEmailVerified: true,
      emailVerificationToken: null,
      emailVerificationExpires: null,
    },
  });

  res.json({ message: 'Email verified. Thank you!', user: publicUser(verifiedUser) });
};

// POST /auth/resend-verification   (logged in)
const resendVerification = async (req, res) => {
  if (req.user.isEmailVerified) {
    return res.status(400).json({ message: 'Your email is already verified' });
  }

  const emailSent = await sendVerificationEmail(req, req.user);
  if (!emailSent) {
    return res.status(500).json({ message: 'Could not send verification email. Please try again later' });
  }

  res.json({ message: 'Verification email sent. Check your inbox' });
};

// POST /auth/login
const login = async (req, res) => {
  const { email, password } = req.body;

  const user = await prisma.user.findUnique({ where: { email } });
  const passwordMatches = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);

  // Signed up with Google and never set a password: say so instead of "wrong password".
  // (This doesn't reveal anything new: /register already says when an email is taken.)
  if (user && user.password === null) {
    return res.status(401).json({
      message: 'This account uses Google sign-in. Sign in with Google, or use "Forgot password" to set a password',
    });
  }

  if (!user || !passwordMatches) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }

  const token = issueAuthToken(res, user.id);
  res.json({ user: publicUser(user), token });
};

// POST /auth/google   body: { credential }   (the ID token from Google's sign-in button)
// Signs up, links, or logs in, then answers exactly like /auth/login.
const googleSignIn = async (req, res) => {
  const { googleId, email, name } = await verifyGoogleCredential(req.body.credential);

  // 1. Returning Google user
  let user = await prisma.user.findUnique({ where: { googleId } });
  let isNewUser = false;

  if (!user) {
    const existing = await prisma.user.findUnique({ where: { email } });

    if (existing) {
      // 2. Has an account with this email (signed up with a password): link Google to it.
      // If that email was never verified, someone else may have registered it first to
      // take over the account later. Google just proved this person owns the email, so
      // remove the unverified account's password and log out its old sessions.
      const takeoverRisk = !existing.isEmailVerified;
      user = await prisma.user.update({
        where: { id: existing.id },
        data: {
          googleId,
          name: existing.name ?? name,
          isEmailVerified: true,
          emailVerificationToken: null,
          emailVerificationExpires: null,
          ...(takeoverRisk && existing.password && {
            password: null,
            passwordChangedAt: new Date(Date.now() - 1000),
          }),
        },
      });
    } else {
      // 3. Brand new: no password, and already verified (Google checked the email)
      user = await prisma.user.create({ data: { email, name, googleId, isEmailVerified: true } });
      isNewUser = true;
    }
  }

  const token = issueAuthToken(res, user.id);
  res.status(isNewUser ? 201 : 200).json({
    message: isNewUser ? 'Account created with Google' : 'Logged in with Google',
    user: publicUser(user),
    token,
  });
};

// POST /auth/logout
const logout = (req, res) => {
  clearAuthCookie(res);
  res.json({ message: 'Logged out' });
};

// GET /auth/me
const getMe = (req, res) => {
  res.json({ user: req.user });
};

// POST /auth/forgot-password
const forgotPassword = async (req, res) => {
  const { email } = req.body;
  // Same response whether or not the account exists, so emails can't be enumerated
  const genericResponse = {
    message: 'If an account with that email exists, a password reset link has been sent',
  };

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return res.json(genericResponse);
  }

  const { rawToken, hashedToken } = createEmailToken();

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordResetToken: hashedToken,
      passwordResetExpires: new Date(Date.now() + RESET_TOKEN_TTL_MS),
    },
  });

  const baseUrl = process.env.CLIENT_URL || apiBaseUrl(req);
  const resetUrl = `${baseUrl}/reset-password/${rawToken}`;

  try {
    await sendEmail({ to: user.email, ...passwordResetEmail({ url: resetUrl }) });
  } catch (error) {
    // Don't leave a usable token around if the email never went out
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordResetToken: null, passwordResetExpires: null },
    });
    console.error('Failed to send password reset email:', error.message);
    return res.status(500).json({ message: 'Could not send reset email. Please try again later' });
  }

  res.json(genericResponse);
};

// POST /auth/reset-password/:token
const resetPassword = async (req, res) => {
  const hashedToken = hashEmailToken(req.params.token);

  const user = await prisma.user.findFirst({
    where: {
      passwordResetToken: hashedToken,
      passwordResetExpires: { gt: new Date() },
    },
  });

  if (!user) {
    return res.status(400).json({ message: 'Reset link is invalid or has expired' });
  }

  const hashedPassword = await bcrypt.hash(req.body.password, SALT_ROUNDS);

  const updatedUser = await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashedPassword,
      passwordResetToken: null,
      passwordResetExpires: null,
      // Clicking a link sent to the inbox proves the user owns the address
      isEmailVerified: true,
      passwordChangedAt: new Date(Date.now() - 1000), // 1s back so the new token below stays valid
    },
  });

  const token = issueAuthToken(res, user.id);
  res.json({ message: 'Password has been reset', user: publicUser(updatedUser), token });
};

// PATCH /auth/change-password
const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await prisma.user.findUnique({ where: { id: req.user.id } });

  // Google-only accounts have no current password to check. They set one through
  // "Forgot password", which proves they own the email (a stolen login token can't).
  if (user.password === null) {
    return res.status(400).json({
      message: 'Your account has no password yet. Use "Forgot password" to set one',
    });
  }

  const passwordMatches = await bcrypt.compare(currentPassword, user.password);
  if (!passwordMatches) {
    return res.status(401).json({ message: 'Current password is incorrect' });
  }

  const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashedPassword,
      passwordChangedAt: new Date(Date.now() - 1000),
    },
  });

  // Old tokens are now invalid; issue a fresh one for this session
  const token = issueAuthToken(res, user.id);
  res.json({ message: 'Password changed', token });
};

export {
  register,
  verifyEmail,
  resendVerification,
  login,
  googleSignIn,
  logout,
  getMe,
  forgotPassword,
  resetPassword,
  changePassword,
};
