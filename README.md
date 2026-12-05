# Backend Refresh

A small Express 5 + Prisma 7 + PostgreSQL API, built as a backend practice project. It has full email/password authentication (register, login, logout, forgot/reset password, change password) and a placeholder movies route.

## Tech stack

- **Node.js** (ES modules)
- **Express 5**: HTTP server and routing (async errors are forwarded to the error handler automatically)
- **Prisma 7** with the `@prisma/adapter-pg` driver adapter: ORM
- **PostgreSQL**: database
- **bcrypt**: password hashing
- **jsonwebtoken** + **cookie-parser**: JWT auth, sent as an httpOnly cookie and in the response body
- **zod**: request body validation
- **express-rate-limit**: brute-force protection on auth endpoints
- **nodemailer**: password reset emails
- **nodemon**: auto-restart in development

## Project structure

```
.
├── prisma/
│   └── schema.prisma            # Data models (currently: User)
├── prisma7.config.ts            # Prisma CLI config (schema path, migrations, DATABASE_URL)
├── src/
│   ├── index.js                 # App entry: middleware, routes, error handling, shutdown handlers
│   ├── config/
│   │   └── db.js                # Prisma client + connectDB / disconnectDB helpers
│   ├── controllers/
│   │   └── authController.js    # register, login, logout, me, forgot/reset/change password
│   ├── middleware/
│   │   ├── authMiddleware.js    # protect: requires a valid JWT, sets req.user
│   │   ├── validate.js          # validate(schema): zod body validation
│   │   └── errorHandler.js      # 404 + central error handler
│   ├── routes/
│   │   ├── authRoutes.js        # /auth router (with rate limiting)
│   │   └── movieRoutes.js       # /movies router
│   ├── utils/
│   │   ├── token.js             # JWT signing/verification, auth cookie, reset tokens
│   │   └── sendEmail.js         # SMTP email (falls back to console logging)
│   ├── validators/
│   │   └── authValidators.js    # zod schemas for auth request bodies
│   └── generated/prisma/        # Generated Prisma client (git-ignored, do not edit)
├── .env                         # Local environment variables (git-ignored)
└── package.json
```

## Prerequisites

- **Node.js 22.18+ or 23.6+.** `src/config/db.js` imports the generated Prisma client directly from a `.ts` file, which needs Node's built-in TypeScript type stripping.
- A **PostgreSQL** database, either local or hosted. `npx create-db` gives you a free hosted one.

## Getting started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Create a `.env` file** in the project root:

   ```env
   DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE?schema=public"
   NODE_ENV=development
   PORT=5001

   JWT_SECRET=<long random string>
   JWT_EXPIRES_IN=7d

   # CLIENT_URL=http://localhost:3000

   # SMTP_HOST=smtp.gmail.com
   # SMTP_PORT=587
   # SMTP_USER=
   # SMTP_PASS=
   # EMAIL_FROM="Backend Refresh <no-reply@example.com>"
   ```

   Generate a secret with:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

   | Variable         | Required | Description |
   | ---------------- | -------- | ----------- |
   | `DATABASE_URL`   | Yes      | PostgreSQL connection string |
   | `JWT_SECRET`     | Yes      | Secret for signing JWTs. The server refuses to start without it |
   | `JWT_EXPIRES_IN` | No       | JWT lifetime (default `7d`) |
   | `NODE_ENV`       | No       | `development` logs every Prisma query and includes stack traces in errors; `production` makes the auth cookie `secure` and trusts the proxy |
   | `PORT`           | No       | Port the server listens on (default `5001`) |
   | `CLIENT_URL`     | No       | Frontend base URL used in reset links (default: this server's URL) |
   | `SMTP_HOST`      | No       | SMTP server. **If unset, reset emails are printed to the console**, which is handy for local testing |
   | `SMTP_PORT`      | No       | Default `587`; `465` turns on TLS |
   | `SMTP_USER` / `SMTP_PASS` | With SMTP | SMTP credentials (for Gmail, use an [app password](https://myaccount.google.com/apppasswords)) |
   | `EMAIL_FROM`     | No       | Sender address (default: `SMTP_USER`) |

3. **Run migrations and generate the Prisma client**

   The Prisma config file is named `prisma7.config.ts` rather than the default `prisma.config.ts`, so pass it explicitly:

   ```bash
   npx prisma migrate dev --config prisma7.config.ts --name add_auth
   npx prisma generate --config prisma7.config.ts
   ```

   (Renaming the file to `prisma.config.ts` lets you drop the `--config` flag.)

   > `password` is a required column. If your `User` table already has rows, the migration can't add it. In development, reset the database with `npx prisma migrate reset --config prisma7.config.ts` (this deletes all data).

4. **Start the dev server**

   ```bash
   npm run dev
   ```

   The server starts on `http://localhost:5001` and logs `Database connected` once Prisma connects. If the connection fails, the process exits.

## Authentication

### How it works

- Passwords are hashed with bcrypt (12 rounds). They must be 8–72 characters.
- On register, login, password reset and password change, the server issues a JWT. It is:
  - set as an **httpOnly cookie** named `jwt` (`sameSite=strict`, `secure` in production), for browsers, and
  - returned as `token` in the JSON body, for mobile apps, Postman, etc.
- Protected routes accept either the cookie or an `Authorization: Bearer <token>` header.
- Changing or resetting a password sets `passwordChangedAt`, which **invalidates every token issued before it** (logs out other devices).
- Forgot-password generates a random token, emails it, and stores only its SHA-256 hash. It expires after **15 minutes** and works once.
- Forgot-password returns the same message whether or not the email exists, and login says "Invalid email or password" in both cases, so attackers can't discover which emails are registered.
- Register, login, forgot-password and reset-password are limited to **10 requests per 15 minutes per IP**.
- Emails are trimmed and lowercased before being stored or looked up.

### Endpoints

All bodies are JSON (`Content-Type: application/json`).

| Method | Path                          | Auth | Body                                   | Success |
| ------ | ----------------------------- | ---- | -------------------------------------- | ------- |
| POST   | `/auth/register`              | –    | `{ name?, email, password }`           | `201 { user, token }` |
| POST   | `/auth/login`                 | –    | `{ email, password }`                  | `200 { user, token }` |
| POST   | `/auth/logout`                | –    | –                                      | `200`, clears the cookie |
| GET    | `/auth/me`                    | ✅   | –                                      | `200 { user }` |
| POST   | `/auth/forgot-password`       | –    | `{ email }`                            | `200` generic message, sends the reset email |
| POST   | `/auth/reset-password/:token` | –    | `{ password }`                         | `200 { user, token }` |
| PATCH  | `/auth/change-password`       | ✅   | `{ currentPassword, newPassword }`     | `200 { token }` |

Error responses look like `{ "message": "..." }`. Validation errors (`400`) also include `errors: [{ field, message }]`.

| Status | When |
| ------ | ---- |
| 400 | Validation failed, invalid JSON, or invalid/expired reset token |
| 401 | Wrong credentials, missing/invalid/expired JWT, or the password changed since the token was issued |
| 409 | Email already registered |
| 429 | Rate limit hit |

### Try it with curl

```bash
# Register
curl -X POST http://localhost:5001/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Ada","email":"ada@example.com","password":"supersecret"}'

# Login (saves the cookie to cookies.txt)
curl -X POST http://localhost:5001/auth/login -c cookies.txt \
  -H "Content-Type: application/json" \
  -d '{"email":"ada@example.com","password":"supersecret"}'

# Current user, using the cookie...
curl http://localhost:5001/auth/me -b cookies.txt
# ...or using the token from the response body
curl http://localhost:5001/auth/me -H "Authorization: Bearer <token>"

# Forgot password (without SMTP configured, the reset link is printed in the server console)
curl -X POST http://localhost:5001/auth/forgot-password \
  -H "Content-Type: application/json" \
  -d '{"email":"ada@example.com"}'

# Reset password with the token from the link
curl -X POST http://localhost:5001/auth/reset-password/<token> \
  -H "Content-Type: application/json" \
  -d '{"password":"evenmoresecret"}'
```

### Protecting your own routes

```js
import { protect } from '../middleware/authMiddleware.js';

router.post('/', protect, (req, res) => {
  // req.user = { id, email, name, createdAt }
});
```

### Frontend notes

- To use the cookie from a browser app on a different origin, you'll need CORS with `credentials: true` (for example the `cors` package) and `fetch(..., { credentials: 'include' })`. With `sameSite=strict`, the frontend and API must be on the same site; switch to `sameSite: 'none'` (plus `secure`) for fully cross-site setups.
- The reset email links to `${CLIENT_URL}/reset-password/<token>`. Your frontend page at that path should read the token and `POST` the new password to `/auth/reset-password/<token>`.

## Other endpoints

| Method | Path      | Description |
| ------ | --------- | ----------- |
| GET    | `/`       | Health check, returns `Hello World!` |
| GET    | `/movies` | Placeholder, returns `Movies` |

## Data model

```prisma
model User {
  id        String   @id @default(uuid())
  email     String   @unique
  name      String?
  password  String

  passwordResetToken   String?   @unique   // SHA-256 hash of the emailed token
  passwordResetExpires DateTime?
  passwordChangedAt    DateTime?            // JWTs issued before this are rejected

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}
```

A `Movie` model is sketched (commented out) in `prisma/schema.prisma`.

## Process lifecycle

`src/index.js` handles shutdown so the database connection is always closed:

- **SIGTERM**: stops accepting connections, disconnects Prisma, exits with code 0.
- **Unhandled promise rejection**: closes the server, disconnects Prisma, exits with code 1.
- **Uncaught exception**: disconnects Prisma, exits with code 1.

## Next steps

- [ ] Define the `Movie` model and real `/movies` CRUD endpoints (use `protect` for write routes)
- [ ] Email verification on sign-up
- [ ] Add a test setup (the `npm test` script is a placeholder)

## Scripts

| Command       | Description |
| ------------- | ----------- |
| `npm run dev` | Start the server with nodemon (auto-reload) |
| `npm test`    | Placeholder, no tests yet |
#   B a c k e n d - R e f r e s h  
 