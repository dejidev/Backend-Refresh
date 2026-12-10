import { z } from 'zod';

const email = z.string().trim().toLowerCase().email('Invalid email address');

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters'); // bcrypt only uses the first 72 bytes

// Unknown fields are stripped, so a "role" sent to /register is ignored.
// Everyone signs up as USER; only an admin can change roles.
const registerSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  email,
  password,
});

const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});

const forgotPasswordSchema = z.object({ email });

const resetPasswordSchema = z.object({ password });

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: password,
});

// POST /auth/google: the ID token from Google's sign-in button (a long signed string)
const googleSignInSchema = z.object({
  credential: z.string({ message: 'credential is required' }).min(1, 'credential is required').max(4096),
});

export {
  googleSignInSchema,
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
};
