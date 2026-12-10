# Backend Refresh

The API for a movie community platform: discover movies, watch trailers, see what's trending, recommend movies and discuss them. See [Project scope](#project-scope) and the [Roadmap](#roadmap).

**Building the frontend?** Start with [SCOPE.md](SCOPE.md): pages, auth, every endpoint and data shapes.

User accounts are done: register, log in, verify your email, reset your password, and USER / ADMIN roles.

Built with **Express**, **Prisma** and **PostgreSQL**.

---

## Quick start

**1. Install packages**

```bash
npm install
```

**2. Create a `.env` file** in the project folder (copy `.env.example` and fill it in):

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

Open http://localhost:5001. You should see `{"status":"ok"}`.

**Interactive API docs:** http://localhost:5001/docs. Every endpoint is listed there, and you can try them in the browser (click **Authorize** and paste your login token).

> You need **Node.js 22.18 or newer** and a PostgreSQL database. [Neon](https://neon.tech) has a free one.

---

## API

All requests and responses use JSON. The full list, with every response shape, is in [SCOPE.md](SCOPE.md#5-endpoints).

### Accounts

| What it does       | Method & URL                       | Send this                              |
| ------------------ | ---------------------------------- | -------------------------------------- |
| Create an account  | `POST /auth/register`              | `name` (optional), `email`, `password` |
| Verify email       | `GET /auth/verify-email/:token`    | nothing (link from the email)          |
| Resend verification email 🔒 | `POST /auth/resend-verification` | nothing                     |
| Log in             | `POST /auth/login`                 | `email`, `password`                    |
| Sign in with Google | `POST /auth/google`               | `credential` (from Google's button)    |
| Log out            | `POST /auth/logout`                | nothing                                |
| Get my account 🔒  | `GET /auth/me`                     | nothing                                |
| Forgot password    | `POST /auth/forgot-password`       | `email`                                |
| Reset password     | `POST /auth/reset-password/:token` | `password`                             |
| Change password 🔒 | `PATCH /auth/change-password`      | `currentPassword`, `newPassword`       |

🔒 = you must be logged in.

### Everything else

| Area | Routes |
| ---- | ------ |
| Movies | `GET /movies` (search / browse), `/movies/genres`, `/movies/popular`, `/movies/:id`, `/movies/:id/cast`, `/movies/:id/where-to-watch` |
| My movies ✅✉️ | `PUT /movies/:id/me` (watched, 👍👎, watchlist), `GET /me/watchlist`, `GET /me/watched` 🔒 |
| Trending | `GET /trending/worldwide`, `/trending/here`, `/movies/most-recommended` |
| Discussion | `GET`/`POST /movies/:id/comments`, `GET /comments/:id`, `/comments/:id/replies`, `PATCH`/`DELETE /comments/:id`, `POST`/`DELETE /comments/:id/like` |
| Admin 🛡️ | `GET /users`, `GET /users/:id`, `PATCH /users/:id/role`, `DELETE /users/:id`, and deleting any comment |

✅✉️ = logged in **and** email verified. 🛡️ = admins only.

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

## Sign in with Google

People can sign up and log in with their Google account. It ends exactly like a normal login: same token, same cookie, same `user`.

- **New people** get an account with no password, already **email-verified** (Google checked the address), so they skip the verification email.
- **Same email as an existing account?** Google is linked to that account; it stays one account. If that account had never verified its email, its password is removed and its old sessions are logged out, because someone else may have registered the address first.
- **Google-only users who want a password** use "Forgot password". `user.hasPassword` and `user.googleLinked` show which login methods an account has.

**Setup:** in [Google Cloud Console](https://console.cloud.google.com) → APIs & Services → Credentials, create an **OAuth client ID** (Web application). Under **Authorized JavaScript origins** add `http://localhost:5001` (for the test page), your frontend (e.g. `http://localhost:3000`) and later your live URLs. Put the client ID in `GOOGLE_CLIENT_ID`. The client secret is **not** needed.

**Try it:** start the server and open http://localhost:5001/dev/google-login (development only). Sign in, and you'll see the API's answer.

## How "forgot password" works

1. Send your email to `/auth/forgot-password`.
2. You get an email with a reset link. It works **once** and expires in **15 minutes**.
3. Send your new password to `/auth/reset-password/<token from the link>`.

**No email set up?** That's fine. The reset link is printed in the server terminal instead.

---

## Testing with Requestly (or Postman)

The [requestly/](requestly/) folder has every endpoint ready to import:

- `Backend-Refresh.postman_collection.json`: 74 requests in 7 folders (Auth, Admin, Movies, My movies, Trending, Discussion, Should fail)
- `Backend-Refresh-Local.postman_environment.json`: the variables (`baseUrl`, `email`, `token`, …)

1. In Requestly, open **API Client → Import → Postman**, and select **both** files.
2. Select the **Backend Refresh - Local** environment.
3. Run **Register** first. It creates a fresh user and saves the `token` automatically.
   To receive a real verification email, set `myEmail` to your Resend sign-up address and run **Register (my real inbox)** instead.
4. For the **Admin** folder, run `npm run set-role -- <email> ADMIN` and put that email and password in `adminEmail` / `adminPassword`.
5. For **Verify email** and **Reset password**, copy the token from the end of the emailed link (or the one printed in the server terminal) into `verifyToken` / `resetToken`.

## Automated tests

```bash
npm test              # run everything once
npm run test:watch    # re-run when you save a file
npx vitest run tests/unit             # only the fast tests (no database)
npx vitest run tests/integration/comments.test.js   # one file
```

- **`tests/unit/`**: pure logic (scoring, validation, TMDB helpers). Takes seconds; needs nothing.
- **`tests/integration/`**: real HTTP requests to the app with [Supertest](https://github.com/ladjs/supertest), against a real database. TMDB is replaced by a fake, and emails are captured instead of sent.

**Which database do tests use?** `TEST_DATABASE_URL` if you set it, otherwise `DATABASE_URL`. Tests only create users whose email starts with `vitest-` and movies with TMDB ids from 2,000,000,000 up, and delete them when they finish, so your real data is not touched. Still, the safest setup is a separate test database: in Neon, create a **branch** called `test`, copy its connection string into `TEST_DATABASE_URL`, and run `npx prisma migrate deploy --config prisma7.config.ts` against it once.

Integration tests take a few minutes on a free Neon database (it is far away and every request waits for it). That's normal.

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
| `LOG_QUERIES`    | No      | `true` prints every database query (noisy; for debugging) |
| `DEFAULT_COUNTRY`| No      | Country for "where to watch" when none is given (default `NG`) |
| `GOOGLE_CLIENT_ID` | No    | Turns on "Sign in with Google" (see below). Public, not a secret |
| `TMDB_READ_TOKEN`| Yes*    | TMDB "API Read Access Token", needed for movies. Free at themoviedb.org |
| `PORT`           | No      | Server port (default `5001`) |
| `JWT_EXPIRES_IN` | No      | How long login lasts (default `7d`) |
| `CLIENT_URL`     | No      | Your frontend URL, used in email links (and allowed by CORS) |
| `CORS_ORIGINS`   | No      | Websites allowed to call the API from a browser, comma-separated: `https://my-app.com,https://www.my-app.com`. Falls back to `CLIENT_URL`. Outside production any `http://localhost` port is allowed |
| `TEST_DATABASE_URL` | No   | Database for `npm test` (see Automated tests) |
| `RESEND_API_KEY` | No      | Sends emails with [Resend](https://resend.com). Used first if set |
| `EMAIL_FROM`     | No      | Sender, e.g. `Backend Refresh <onboarding@resend.dev>` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | No | Any SMTP service instead (Gmail, Brevo, Mailtrap) |

With no email service set, emails are printed in the server terminal.

**Check your email settings** without registering anyone: `npm run test-email` (or `npm run test-email -- someone@example.com`).

> **Resend free plan without your own domain:** you can only send **from** `onboarding@resend.dev` **to the email you signed up to Resend with**. To email anyone, verify a domain at resend.com/domains and change `EMAIL_FROM` to use it.

---

## Deploying (Render + Neon)

The API runs on [Render](https://render.com) (free plan) and uses your [Neon](https://neon.tech) database. Everything Render needs is in [render.yaml](render.yaml).

**Before you start:** push this project to GitHub, and check that the **Actions** tab shows a green tick (the tests passed).

**1. A database for production.** In Neon, open your project and create a **branch** called `production` (or use the main branch and make a `dev` branch for your laptop). Copy its connection string. Keeping your laptop and the live site on different branches means testing never touches real users' data.

**2. Create the service.** In Render: **New → Blueprint**, connect GitHub and pick this repository. Render reads `render.yaml` and asks for:

| Setting | What to put |
| ------- | ----------- |
| `DATABASE_URL` | The Neon connection string from step 1 |
| `TMDB_READ_TOKEN` | Same as in your `.env` |
| `RESEND_API_KEY` | A Resend key (make a new one for production) |
| `EMAIL_FROM` | `Backend Refresh <onboarding@resend.dev>`, or your own domain once verified |
| `CLIENT_URL` | Your frontend's live URL. Leave empty until you have one: email links then open the API directly |
| `CORS_ORIGINS` | Same as `CLIENT_URL` (add more, comma-separated). Leave empty for now |
| `GOOGLE_CLIENT_ID` | Same as in your `.env`. Also add your live frontend URL to the OAuth client's Authorized JavaScript origins |

`JWT_SECRET` is generated by Render automatically. Never reuse your local one.

**3. Deploy.** Render installs packages, applies migrations (`prisma migrate deploy`) and starts the server. When it's live, open `https://<your-service>.onrender.com/docs`.

**4. Make yourself admin** on the live database: in your terminal, temporarily point `DATABASE_URL` at the production branch, then run `npm run set-role -- you@example.com ADMIN`. Or run that command from Render's **Shell** tab. Optionally fill the movie list with `npm run import-movies` the same way.

**After that:** every push to `master` runs the tests on GitHub, and Render deploys only when they pass (`autoDeployTrigger: checksPass`).

**Free plan limits:** the server sleeps after 15 minutes without requests, and the first request afterwards takes up to a minute to wake it (Neon also sleeps). Fine for a portfolio project; a paid plan removes this.

## Common problems

**"Validation failed … received undefined"**
Your request body is empty. In Postman, use **Body → raw → JSON**. In code, send the header `Content-Type: application/json`.

**"The table `public.User` does not exist"**
The tables haven't been created yet. Run step 3 of the Quick start.

**"Cannot read properties of undefined (reading 'findUnique')" after adding a model**
Prisma 7's `migrate dev` doesn't update the Prisma client. Run `npx prisma generate --config prisma7.config.ts` after every schema change, then restart the server.

**`P1001: Can't reach database server` when running `prisma migrate`**
Your network may have broken IPv6. Open PowerShell **as Administrator** and run:

```powershell
netsh interface ipv6 set prefixpolicy ::ffff:0:0/96 60 4
```

Then try again. (To undo: `netsh interface ipv6 set prefixpolicy ::ffff:0:0/96 35 4`)

**The first request is slow, or `prisma migrate` fails with P1001 after a break**
Free Neon databases go to sleep when idle. The first connection wakes them up, which can take a few seconds. Start the server (`npm run dev`) or open Prisma Studio to wake it, then run the migration again.

**"Account created, but the verification email could not be sent"**
The server terminal shows why. With Resend's free plan, you can only email your own Resend account address (see Settings). The account still exists, so use `POST /auth/resend-verification` once email works.

**"Too many attempts"**
You hit the limit of tries per 15 minutes (10 in production, 100 in development). Wait, or restart the server to reset it.

---

## Project folders

```
src/
├── index.js        Starts the server
├── app.js          Builds the app: security, CORS, routes (tests import this)
├── config/         Database connection
├── docs/           API documentation (OpenAPI), shown at /docs
├── routes/         URLs (which function handles which URL)
├── controllers/    What each URL actually does
├── services/       The rules and database/TMDB work behind the controllers
├── middleware/     Login check, input checking, error handling
├── validators/     Rules for request data
└── utils/          Tokens, email, cache helpers
prisma/
└── schema.prisma   Database tables
tests/
├── unit/           Fast tests of pure logic
└── integration/    Requests to the real app and database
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

**Goal:** a **movie community platform**. People discover movies, watch trailers, see what's trending **on the platform**, recommend movies, and discuss them.

| Feature | What it means | Data comes from |
| ------- | ------------- | --------------- |
| **Browse movies** | Search and browse; movie page with poster, overview, cast, genres, release date | [TMDB API](https://developer.themoviedb.org), saved in our database |
| **Trailers** | Trailer on the movie page, when one exists | TMDB (YouTube trailer IDs) |
| **Where to watch** | Netflix, Prime, Showmax, … for your country | TMDB watch providers |
| **Watched, recommend, watchlist** | Mark a movie as watched, give 👍 / 👎, save it for later | Our users |
| **Trending** | *Trending worldwide* (TMDB) and *Trending here* (most watched, recommended and discussed on our platform this week) | TMDB + our users |
| **Discussion** | Comments on each movie, replies, likes, spoiler tag, admin moderation | Our users |

**Rules**
- Anyone can browse. You must be **logged in with a verified email** to recommend, comment or like.
- Admins can delete any comment and manage users.

**In scope:** the API (backend) only.
**Out of scope (for now):** hosting or streaming movies, a frontend website, private messages, real-time chat.

> We never host movie files or link to unofficial copies. "Watch" buttons only point to official services or legally free sources.

---

## Roadmap

### Phase 1: Accounts ✅
*Learn: hashing passwords, tokens, middleware*

- [x] Register, log in, log out, get my account
- [x] Forgot / reset / change password
- [x] Roles: `USER` and `ADMIN`
- [x] Email verification
- [x] Input checks and rate limiting

### Phase 2: Movies from TMDB ✅
*Learn: designing tables, calling an external API, caching*

- [x] Get a free TMDB API key and add `TMDB_READ_TOKEN` to `.env`
- [x] `Movie` table: `tmdbId` (unique), title, overview, poster, backdrop, release date, runtime, genres, TMDB rating
- [x] A small TMDB helper (`src/services/tmdb.js`) for all TMDB calls
- [x] `GET /movies/:id`: show a movie, fetching it from TMDB and saving it the first time (`:id` = our id or a TMDB id)
- [x] `GET /movies/popular`: popular movies from TMDB
- [x] An import script that saves ~100 popular movies (`npm run import-movies`)

### Phase 3: Search, trailers and where to watch ✅
*Learn: query parameters, pagination, combining data*

- [x] `GET /movies?search=…&genre=…&year=…&sort=…&page=…`: search and filter, with pages
- [x] `GET /movies/genres`: genre names for a filter dropdown
- [x] Trailer on `GET /movies/:id` (YouTube key from TMDB)
- [x] `GET /movies/:id/where-to-watch?country=NG`
- [x] `GET /movies/:id/cast`: top 10 actors
- [x] In-memory cache for TMDB lists, cast and providers

### Phase 4: Watched, recommend, watchlist ✅
*Learn: relations between tables, unique constraints, counting*

- [x] `UserMovie` table linking a user to a movie: `watched`, `recommend` (👍 / 👎 / none), `inWatchlist`
- [x] `PUT /movies/:id/me`: set my watched / recommend / watchlist for a movie (verified users only)
- [x] `GET /me/watchlist` and `GET /me/watched`
- [x] Movie page shows counts (watched, 👍, 👎, in watchlists) and, when logged in, my own status

### Phase 5: Trending ✅
*Learn: aggregation queries, scoring, caching*

- [x] `GET /trending/worldwide`: from TMDB (`?window=day|week`)
- [x] `GET /trending/here`: score each movie on recent activity (👍 ×3, watched ×2, comment ×2, 👎 ×1, watchlist ×1)
- [x] `GET /movies/most-recommended`: highest 👍 rate (Wilson score, minimum number of votes)

### Phase 6: Discussion ✅
*Learn: nested data, ownership rules, moderation*

- [x] `Comment` table: user, movie, text, `isSpoiler`, optional `parentId` for replies (one level deep)
- [x] `GET /movies/:id/comments` (newest or most liked, with pages) and `GET /comments/:id/replies`
- [x] `POST /movies/:id/comments` and replies (verified users only, max 5 a minute in production)
- [x] Edit or delete **your own** comments (a comment with replies is kept as "[deleted]")
- [x] Like / unlike a comment (`CommentLike` table)
- [x] Admins can delete any comment
- [x] Comments count toward "trending here", and the movie page shows a comment count

### Phase 7: Make it solid ✅
*Learn: testing, security, documentation*

- [x] Automated tests with Vitest + Supertest (`npm test`, 76 tests)
- [x] Security headers (`helmet`), CORS for a future frontend, a general rate limit
- [x] Cache TMDB responses so we don't hit their limits (movies saved in our database, lists cached in memory, automatic retry when TMDB says "too many requests")
- [x] API documentation page (Swagger) at `/docs`

### Phase 8: Go live
*Learn: deployment, CI*

- [x] GitHub Actions: run all tests on every push, against a temporary PostgreSQL ([ci.yml](.github/workflows/ci.yml))
- [x] Render Blueprint ([render.yaml](render.yaml)): builds, runs `prisma migrate deploy` on each deploy, and deploys only when tests pass
- [ ] Create the service on Render with a production Neon branch (see **Deploying**)
- [ ] Add the live URL to this README

### Ideas for later

- "Because you liked X" recommendations
- Follow other users and see their activity
- Notifications when someone replies to you
- Users' own movie lists ("Best Nollywood of 2026")
- A frontend (React or Next.js) that uses this API
