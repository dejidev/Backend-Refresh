import bcrypt from 'bcrypt';
import { prisma } from '../config/db.js';
import {
  issueAuthToken,
  clearAuthCookie,
  createResetToken,
  hashResetToken,
} from '../utils/token.js';
import { sendEmail } from '../utils/sendEmail.js';

const SALT_ROUNDS = 12;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes

// Used so login takes the same time whether or not the email exists
const DUMMY_HASH = bcrypt.hashSync('timing-attack-dummy-password', SALT_ROUNDS);

// Fields that are safe to send to the client
const publicUser = (user) => ({
  id: user.id,
  email: user.email,
  name: user.name,
  role: user.role,
  createdAt: user.createdAt,
});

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

  const token = issueAuthToken(res, user.id);
  res.status(201).json({ user: publicUser(user), token });
};

// POST /auth/login
const login = async (req, res) => {
  const { email, password } = req.body;

  const user = await prisma.user.findUnique({ where: { email } });
  const passwordMatches = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);

  if (!user || !passwordMatches) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }

  const token = issueAuthToken(res, user.id);
  res.json({ user: publicUser(user), token });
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

  const { rawToken, hashedToken } = createResetToken();

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordResetToken: hashedToken,
      passwordResetExpires: new Date(Date.now() + RESET_TOKEN_TTL_MS),
    },
  });

  const baseUrl = process.env.CLIENT_URL || `${req.protocol}://${req.get('host')}`;
  const resetUrl = `${baseUrl}/reset-password/${rawToken}`;

  try {
    await sendEmail({
      to: user.email,
      subject: 'Reset your password',
      text:
        `You requested a password reset.\n\n` +
        `Use this link to set a new password (valid for 15 minutes):\n${resetUrl}\n\n` +
        `If you didn't request this, you can ignore this email.`,
      html:
        `<p>You requested a password reset.</p>` +
        `<p><a href="${resetUrl}">Set a new password</a> (valid for 15 minutes).</p>` +
        `<p>If you didn't request this, you can ignore this email.</p>`,
    });
  } catch (error) {
    // Don't leave a usable token around if the email never went out
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordResetToken: null, passwordResetExpires: null },
    });
    console.error('Failed to send password reset email:', error);
    return res.status(500).json({ message: 'Could not send reset email. Please try again later' });
  }

  res.json(genericResponse);
};

// POST /auth/reset-password/:token
const resetPassword = async (req, res) => {
  const hashedToken = hashResetToken(req.params.token);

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

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashedPassword,
      passwordResetToken: null,
      passwordResetExpires: null,
      passwordChangedAt: new Date(Date.now() - 1000), // 1s back so the new token below stays valid
    },
  });

  const token = issueAuthToken(res, user.id);
  res.json({ message: 'Password has been reset', user: publicUser(user), token });
};

// PATCH /auth/change-password
const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await prisma.user.findUnique({ where: { id: req.user.id } });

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

export { register, login, logout, getMe, forgotPassword, resetPassword, changePassword };
