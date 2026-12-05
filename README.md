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
  "user": { "id": "…", "email": "ada@example.com", "name": "Ada Lovelace" },
  "token": "eyJhbGciOi…"
}
```

### Rules

- Passwords must be **8 to 72 characters**.
- Emails are saved in lowercase.
- Login, register and password reset allow **10 tries per 15 minutes**.

---

## How login works

1. When you register or log in, the server gives you a **token**.
2. The token is saved in a **cookie** automatically, and also returned in the response.
3. For 🔒 routes, send either the cookie or this header:
   ```
   Authorization: Bearer <your token>
   ```
4. Tokens last **7 days**. Changing your password logs you out on all other devices.

## How "forgot password" works

1. Send your email to `/auth/forgot-password`.
2. You get an email with a reset link. It works **once** and expires in **15 minutes**.
3. Send your new password to `/auth/reset-password/<token from the link>`.

**No email set up?** That's fine. The reset link is printed in the server terminal instead.

---

## Testing with Postman or Thunder Client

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
| `CLIENT_URL`     | No      | Your frontend URL, used in reset links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | No | Email settings for sending reset links |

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

**"Too many attempts"**
You hit the limit of 10 tries in 15 minutes. Wait, or restart the server to reset it.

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

## Next steps

- [ ] Add a `Movie` table and movie routes
- [ ] Email verification on sign-up
- [ ] Automated tests
