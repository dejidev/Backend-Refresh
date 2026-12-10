import { prisma } from '../config/db.js';
import { COOKIE_NAME, verifyToken } from '../utils/token.js';

// Reads the JWT (Authorization: Bearer <token> or the httpOnly cookie) and loads the user.
// Returns { user } on success, or { error } explaining why not.
const authenticate = async (req) => {
  let token;

  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (req.cookies?.[COOKIE_NAME]) {
    token = req.cookies[COOKIE_NAME];
  }

  if (!token) {
    return { error: 'Not authenticated' };
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch {
    return { error: 'Invalid or expired token' };
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isEmailVerified: true,
      createdAt: true,
      passwordChangedAt: true,
      password: true, // only to report hasPassword; removed below
      googleId: true,
    },
  });

  if (!user) {
    return { error: 'User no longer exists' };
  }

  // Reject tokens issued before the last password change/reset
  if (user.passwordChangedAt && decoded.iat * 1000 < user.passwordChangedAt.getTime()) {
    return { error: 'Password was changed. Please log in again' };
  }

  const { passwordChangedAt, password, googleId, ...safeUser } = user;
  return { user: { ...safeUser, hasPassword: password !== null, googleLinked: googleId !== null } };
};

// Requires a valid login. Attaches the user (without password fields) to req.user.
const protect = async (req, res, next) => {
  const { user, error } = await authenticate(req);
  if (error) {
    return res.status(401).json({ message: error });
  }

  req.user = user;
  next();
};

// For public routes that show extra info when logged in (e.g. "my 👍" on a movie page).
// Sets req.user if the visitor is logged in; never blocks the request.
const optionalAuth = async (req, res, next) => {
  const { user } = await authenticate(req);
  if (user) req.user = user;
  next();
};

// Allows only users whose role is in the list. Use after protect:
//   router.delete('/:id', protect, authorize('ADMIN'), handler)
// The role is read fresh from the database in protect, so role changes apply immediately.
const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Not authenticated' });
  }

  if (!allowedRoles.includes(req.user.role)) {
    return res.status(403).json({ message: 'You do not have permission to do this' });
  }

  next();
};

// Allows only users who have verified their email. Use after protect:
//   router.post('/watchlist', protect, requireVerifiedEmail, handler)
const requireVerifiedEmail = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Not authenticated' });
  }

  if (!req.user.isEmailVerified) {
    return res.status(403).json({
      message: 'Please verify your email first. Use /auth/resend-verification to get a new link',
    });
  }

  next();
};

export { protect, optionalAuth, authorize, requireVerifiedEmail };