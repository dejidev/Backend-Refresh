# Backend Refresh

A simple Node.js API with user accounts. You can register, log in, log out, and reset a forgotten password.

Built with **Express**, **Prisma** and **PostgreSQL**.

---

## Quick start

**1. Install packages**

```bash
npm install
```

**2. Create a `.env` file** in the project folder:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE"
JWT_SECRET=any-long-random-text
NODE_ENV=development
```

To make a good `JWT_SECRET`, run:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**3. Create the database tables**

```bash
npx prisma migrate dev --config prisma7.config.ts --name init
```

**4. Start the server**

```bash
npm run dev
```

Open http://localhost:5001. You should see `Hello World!`

> You need **Node.js 22.18 or newer** and a PostgreSQL database. [Neon](https://neon.tech) has a free one.

---

## API

All requests and responses use JSON. Every route starts with `/auth`.

| What it does       | Method & URL                       | Send this                              |
| ------------------ | ---------------------------------- | -------------------------------------- |
| Create an account  | `POST /auth/register`              | `name` (optional), `email`, `password` |
| Verify email       | `GET /auth/verify-email/:token`    | nothing (link from the email)          |
| Resend verification email 🔒 | `POST /auth/resend-verification` | nothing                     |
| Log in             | `POST /auth/login`                 | `email`, `password`                    |
| Log out            | `POST /auth/logout`                | nothing                                |
| Get my account 🔒  | `GET /auth/me`                     | nothing                                |
| Forgot password    | `POST /auth/forgot-password`       | `email`                                |
| Reset password     | `POST /auth/reset-password/:token` | `password`                             |
| Change password 🔒 | `PATCH /auth/change-password`      | `currentPassword`, `newPassword`       |

🔒 = you must be logged in.

### Example: register

```json
POST /auth/register

{
  "name": "Ada Lovelace",
  "email": "ada@example.com",
  "password": "supersecret123"
}
```

Response:

```json
{
  "message": "Account created. Check your email to verify your address",
  "user": { "id": "…", "email": "ada@example.com", "name": "Ada Lovelace", "role": "USER", "isEmailVerified": false },
  "token": "eyJhbGciOi…"
}
```

### Rules

- Passwords must be **8 to 72 characters**.
- Emails are saved in lowercase.
- Login, register and password reset allow **10 tries per 15 minutes** in production (100 in development).

---

## How login works

1. When you register or log in, the server gives you a **token**.
2. The token is saved in a **cookie** automatically, and also returned in the response.
3. For 🔒 routes, send either the cookie or this header:
   ```
   Authorization: Bearer <your token>
   ```
4. Tokens last **7 days**. Changing your password logs you out on all other devices.

## How email verification works

1. When you register, you get an email with a **Verify email** link. It works **once** and expires in **24 hours**.
2. Clicking it calls `GET /auth/verify-email/<token>`, which sets `isEmailVerified` to `true`.
3. Lost the email, or the link expired? Log in and call `POST /auth/resend-verification`. Older links stop working.
4. Resetting your password also verifies your email, since you clicked a link sent to your inbox.

Unverified users **can still log in**. To make a route need a verified email, add `requireVerifiedEmail`:

```js
import { protect, requireVerifiedEmail } from '../middleware/authMiddleware.js';

router.post('/watchlist', protect, requireVerifiedEmail, addToWatchlist); // unverified → 403
```

**No email service set up?** The links are printed in the server terminal instead.

## Roles (USER and ADMIN)

Everyone signs up as a **USER**. Only an **ADMIN** can make someone else an admin.

**Make your first admin.** Register normally, then run:

```bash
npm run set-role -- you@example.com ADMIN
```

**Admin-only routes** (🛡️ = must be logged in as ADMIN):

| What it does          | Method & URL              | Send this                      |
| --------------------- | ------------------------- | ------------------------------ |
| List users 🛡️         | `GET /users?page=1&limit=20&role=ADMIN` | nothing          |
| Get one user 🛡️       | `GET /users/:id`          | nothing                        |
| Change a user's role 🛡️ | `PATCH /users/:id/role` | `role` (`USER` or `ADMIN`)     |
| Delete a user 🛡️      | `DELETE /users/:id`       | nothing                        |

- Not logged in → `401`. Logged in but not an admin → `403`.
- Admins can't change their own role or delete themselves, so you can't lock yourself out.
- Role changes take effect **immediately**, with no need to log in again.

**Make any route admin-only** with `authorize`:

```js
import { protect, authorize } from '../middleware/authMiddleware.js';

router.delete('/movies/:id', protect, authorize('ADMIN'), deleteMovie);
```

## How "forgot password" works

1. Send your email to `/auth/forgot-password`.
2. You get an email with a reset link. It works **once** and expires in **15 minutes**.
3. Send your new password to `/auth/reset-password/<token from the link>`.

**No email set up?** That's fine. The reset link is printed in the server terminal instead.

---

## Testing with Requestly (or Postman)

The [requestly/](requestly/) folder has every endpoint ready to import:

- `Backend-Refresh.postman_collection.json`: 27 requests in 4 folders (Auth, Admin, Movies, Should fail)
- `Backend-Refresh-Local.postman_environment.json`: the variables (`baseUrl`, `email`, `token`, …)

1. In Requestly, open **API Client → Import → Postman**, and select **both** files.
2. Select the **Backend Refresh - Local** environment.
3. Run **Register** first. It creates a fresh user and saves the `token` automatically.
   To receive a real verification email, set `myEmail` to your Resend sign-up address and run **Register (my real inbox)** instead.
4. For the **Admin** folder, run `npm run set-role -- <email> ADMIN` and put that email and password in `adminEmail` / `adminPassword`.
5. For **Verify email** and **Reset password**, copy the token from the end of the emailed link (or the one printed in the server terminal) into `verifyToken` / `resetToken`.

## Testing by hand

1. Pick the method (for example **POST**) and URL (for example `http://localhost:5001/auth/register`).
2. Open **Body**, choose **raw**, and set the type to **JSON**.
3. Paste your JSON and click **Send**.

From PowerShell:

```powershell
Invoke-RestMethod http://localhost:5001/auth/register -Method Post -ContentType "application/json" `
  -Body '{"name":"Ada","email":"ada@example.com","password":"supersecret123"}'
```

To look at your data in a browser table:

```bash
npx prisma studio --config prisma7.config.ts
```

---

## Settings (`.env`)

| Name             | Needed? | What it does |
| ---------------- | ------- | ------------ |
| `DATABASE_URL`   | Yes     | Your PostgreSQL connection link |
| `JWT_SECRET`     | Yes     | Secret used to sign login tokens. Keep it private |
| `NODE_ENV`       | No      | `development` shows extra logs and error details |
| `PORT`           | No      | Server port (default `5001`) |
| `JWT_EXPIRES_IN` | No      | How long login lasts (default `7d`) |
| `CLIENT_URL`     | No      | Your frontend URL, used in email links |
| `RESEND_API_KEY` | No      | Sends emails with [Resend](https://resend.com). Used first if set |
| `EMAIL_FROM`     | No      | Sender, e.g. `Backend Refresh <onboarding@resend.dev>` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | No | Any SMTP service instead (Gmail, Brevo, Mailtrap) |

With no email service set, emails are printed in the server terminal.

> **Resend free plan without your own domain:** you can only send **from** `onboarding@resend.dev` **to the email you signed up to Resend with**. To email anyone, verify a domain at resend.com/domains and change `EMAIL_FROM` to use it.

---

## Common problems

**"Validation failed … received undefined"**
Your request body is empty. In Postman, use **Body → raw → JSON**. In code, send the header `Content-Type: application/json`.

**"The table `public.User` does not exist"**
The tables haven't been created yet. Run step 3 of the Quick start.

**`P1001: Can't reach database server` when running `prisma migrate`**
Your network may have broken IPv6. Open PowerShell **as Administrator** and run:

```powershell
netsh interface ipv6 set prefixpolicy ::ffff:0:0/96 60 4
```

Then try again. (To undo: `netsh interface ipv6 set prefixpolicy ::ffff:0:0/96 35 4`)

**The first request is slow**
Free Neon databases go to sleep when idle. The first connection wakes it up, which can take a few seconds.

**"Account created, but the verification email could not be sent"**
The server terminal shows why. With Resend's free plan, you can only email your own Resend account address (see Settings). The account still exists, so use `POST /auth/resend-verification` once email works.

**"Too many attempts"**
You hit the limit of tries per 15 minutes (10 in production, 100 in development). Wait, or restart the server to reset it.

---

## Project folders

```
src/
├── index.js        Starts the server
├── config/         Database connection
├── routes/         URLs (which function handles which URL)
├── controllers/    What each URL actually does
├── middleware/     Login check, input checking, error handling
├── validators/     Rules for request data
└── utils/          Tokens and email helpers
prisma/
└── schema.prisma   Database tables
```

## Protecting your own routes

Add `protect` before your handler. The logged-in user is then in `req.user`:

```js
import { protect } from '../middleware/authMiddleware.js';

router.post('/movies', protect, (req, res) => {
  console.log(req.user.email);
});
```

## Project scope

**Goal:** a **Movie Watchlist API**. People sign up, browse movies, and keep a personal list of movies they want to watch, are watching, or have finished, with their own rating.

It's a practice project, so each phase teaches one core backend skill.

**In scope:** the API (backend) only.
**Out of scope (for now):** a frontend website, payments, file uploads, real-time features.

---

## Roadmap

### Phase 1: Accounts ✅
*Learn: hashing passwords, tokens, middleware*

- [x] Register, log in, log out
- [x] Get my account
- [x] Forgot / reset / change password
- [x] Input checks and rate limiting

### Phase 2: Movies
*Learn: database tables, CRUD (create, read, update, delete), user roles*

- [ ] Add a `Movie` table: title, description, release year, genre, runtime, poster URL
- [x] Add a `role` to users: `USER` or `ADMIN`
- [ ] `GET /movies`: list all movies
- [ ] `GET /movies/:id`: get one movie
- [ ] `POST /movies`, `PATCH /movies/:id`, `DELETE /movies/:id`: admins only
- [ ] A seed script that fills the database with ~20 sample movies

### Phase 3: Search and pages
*Learn: query parameters, filtering, pagination*

- [ ] Pages: `GET /movies?page=2&limit=10`
- [ ] Search by title: `GET /movies?search=batman`
- [ ] Filter: `GET /movies?genre=Drama&year=2020`
- [ ] Sort: `GET /movies?sort=year`

### Phase 4: Watchlist
*Learn: relations between tables*

- [ ] Add a `WatchlistItem` table linking a user to a movie, with a status (`PLANNED`, `WATCHING`, `COMPLETED`), a rating (1–10) and notes
- [ ] `GET /watchlist`: my list (filter by status)
- [ ] `POST /watchlist`: add a movie (no duplicates)
- [ ] `PATCH /watchlist/:id`: change status, rating or notes
- [ ] `DELETE /watchlist/:id`: remove a movie
- [ ] Users can only see and change their own list
- [ ] Show each movie's average rating in `GET /movies/:id`

### Phase 5: Make it solid
*Learn: testing, security, documentation*

- [ ] Automated tests with Vitest + Supertest (start with auth and watchlist)
- [ ] Security headers (`helmet`) and CORS for a future frontend
- [ ] API documentation page (Swagger)
- [x] Email verification on sign-up

### Phase 6: Go live
*Learn: deployment, CI*

- [ ] Deploy to Render or Railway, using Neon for the database
- [ ] Run `prisma migrate deploy` on each deploy
- [ ] GitHub Actions: run tests on every push
- [ ] Add the live URL to this README

### Ideas for later

- Reviews that other users can read
- Pull movie data automatically from a public movie API
- Follow friends and see their watchlists
- A frontend (React or Next.js) that uses this API
