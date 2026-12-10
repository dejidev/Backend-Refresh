import express from 'express';
import rateLimit from 'express-rate-limit';
import {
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
} from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import { validate } from '../middleware/validate.js';
import {
  registerSchema,
  loginSchema,
  googleSignInSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
} from '../validators/authValidators.js';

const router = express.Router();

// Slow down brute-force attempts on sensitive endpoints.
// Strict in production; relaxed elsewhere so you can run the whole test collection repeatedly.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === 'production' ? 10 : 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many attempts. Please try again later' },
});

router.post('/register', authLimiter, validate(registerSchema), register);
router.get('/verify-email/:token', authLimiter, verifyEmail);
router.post('/resend-verification', authLimiter, protect, resendVerification);
router.post('/login', authLimiter, validate(loginSchema), login);
router.post('/google', authLimiter, validate(googleSignInSchema), googleSignIn);
router.post('/logout', logout);
router.get('/me', protect, getMe);
router.post('/forgot-password', authLimiter, validate(forgotPasswordSchema), forgotPassword);
router.post('/reset-password/:token', authLimiter, validate(resetPasswordSchema), resetPassword);
router.patch('/change-password', protect, validate(changePasswordSchema), changePassword);

export default router;
