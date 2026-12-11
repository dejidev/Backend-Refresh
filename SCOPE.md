# Movie Community Platform: Scope & API Guide

This document describes **what we are building** and **how the frontend talks to the backend**. Hand it to anyone (or any AI assistant) building the frontend.

- **Backend repo:** this project (Express + Prisma + PostgreSQL)
- **Status key:** ✅ built and tested · 🚧 planned (shapes may change; check back before building against them)

---

## 1. The product

A platform where people **discover movies, watch trailers, see what's trending, recommend movies, and discuss them.**

| Feature | What the user sees | Status |
| ------- | ------------------ | ------ |
| Accounts | Sign up, log in, verify email, reset password | ✅ |
| Browse movies | Search, filter, movie pages with poster, overview, cast, genres | ✅ |
| Trailers | Trailer player on the movie page | ✅ |
| Where to watch | Netflix, Prime, Showmax, … for the user's country | ✅ |
| Watched / recommend / watchlist | Mark as watched, 👍 / 👎, save for later | ✅ |
| Trending | *Trending worldwide* (TMDB) and *Trending here* (our users this week) | ✅ |
| Discussion | Comments, one level of replies, likes, spoiler tag | ✅ |
| Admin | Manage users and roles, remove comments | ✅ |

### Rules everyone must follow
- **Anyone** can browse movies, trailers, trending and comments.
- You must be **logged in with a verified email** to recommend, comment, reply or like.
- Admins can manage users and delete any comment.
- **We never host movies or link to unofficial copies.** "Watch" buttons only go to official services or legally free sources.

### Out of scope (for now)
Hosting or streaming movies, private messages, real-time chat, payments.

---

## 2. Pages the frontend needs

| Page | Route (suggested) | Uses | Status |
| ---- | ----------------- | ---- | ------ |
| Home | `/` | Trending here, Trending worldwide, Most recommended, Popular | ✅ |
| Browse / search | `/movies?search=&genre=&year=&sort=&page=` | `GET /movies`, `GET /movies/genres` | ✅ |
| Movie page | `/movies/:id` | Details, trailer, cast, where to watch, counts, my actions, comments | ✅ |
| Register | `/register` | `POST /auth/register`, plus a "Continue with Google" button (`POST /auth/google`) | ✅ |
| Log in | `/login` | `POST /auth/login`, plus a "Continue with Google" button (`POST /auth/google`) | ✅ |
| **Verify email** | `/verify-email/:token` | `GET /auth/verify-email/:token` | ✅ **required: emails link here** |
| Forgot password | `/forgot-password` | `POST /auth/forgot-password` | ✅ |
| **Reset password** | `/reset-password/:token` | `POST /auth/reset-password/:token` | ✅ **required: emails link here** |
| My account | `/account` | `GET /auth/me`, change password, resend verification | ✅ |
| My watchlist / watched | `/me/watchlist`, `/me/watched` | `GET /me/watchlist`, `GET /me/watched` | ✅ |
| Admin: users | `/admin/users` | `/users` endpoints | ✅ |

> The two **bold** pages must exist with exactly those paths: the backend emails links to `CLIENT_URL/verify-email/<token>` and `CLIENT_URL/reset-password/<token>`. Set `CLIENT_URL` in the backend `.env` to the frontend's address (for example `http://localhost:3000`).

### UI hints
- Show a **"Please verify your email"** banner when `user.isEmailVerified` is `false`, with a "Resend email" button.
- Hide the **Admin** menu unless `user.role === "ADMIN"`. The backend enforces this anyway; the frontend check is just for looks.
- Hide spoiler comments behind a "Show spoiler" click.
- Show "(edited)" when `comment.edited` is `true`, and "[deleted]" when `comment.deleted` is `true`.
- Show **Edit** only on your own comments (`comment.author.id === user.id`). Show **Delete** on your own comments, and on every comment for admins.

---

## 3. Connecting to the API

| | |
| --- | --- |
| Base URL (local) | `http://localhost:5001` |
| Base URL (live) | `https://backend-refresh.vercel.app` (frontend `https://movie-comm-system.vercel.app` is allowed) |
| Format | JSON. Send `Content-Type: application/json` on every request with a body |
| Auth | JWT, sent as a cookie **or** a header (see below) |

### Authentication

Register, login, reset password and change password all return a `token`, and also set an **httpOnly cookie** named `jwt`. The token lasts **7 days**.

Pick **one** way to send it:

**Option A: cookie (recommended for a website)**
```js
fetch('http://localhost:5001/auth/me', { credentials: 'include' });
```
The browser stores and sends the cookie for you. JavaScript can't read it, which protects it from XSS.

**Option B: header (mobile apps, or if cookies give you trouble)**
```js
fetch('http://localhost:5001/auth/me', {
  headers: { Authorization: `Bearer ${token}` },
});
```

**Logging out:** call `POST /auth/logout`, and also delete the token if you stored it yourself (Option B). Tokens can't be revoked early, so a stored token keeps working until it expires.

### Sign in with Google ✅
Use Google's own button (Google Identity Services). Google gives you a `credential`; send it to the API, and you get back exactly what `/auth/login` returns (`{ user, token }` and the cookie).

```html
<script src="https://accounts.google.com/gsi/client" async></script>
<div id="g_id_onload" data-client_id="GOOGLE_CLIENT_ID" data-callback="onGoogleSignIn"></div>
<div class="g_id_signin" data-text="continue_with"></div>
```
```js
window.onGoogleSignIn = async ({ credential }) => {
  const res = await fetch(`${API}/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ credential }),
  });
  const { user, token } = await res.json(); // same as login
};
```
- **Client ID:** ask the backend for it. It's public and safe to put in frontend code. React users can use the `@react-oauth/google` package instead of the snippet above; its `onSuccess` gives the same `credential`.
- **Your site's address must be added** in Google Cloud Console, under the OAuth client's *Authorized JavaScript origins* (for example `http://localhost:3000` and the live URL). Otherwise the button shows an error.
- Google users are **already email-verified**, so skip the "Please verify your email" banner for them.
- If someone registered with a password and later uses Google with the same email, both end up in **one account**.
- A working example: run the backend locally and open http://localhost:5001/dev/google-login.

### CORS (calling the API from a browser) ✅
- **Local development:** any `http://localhost:<port>` frontend (Vite 5173, Next 3000, ...) can call the API, with cookies.
- **Production:** only the websites listed in the backend's `CORS_ORIGINS` setting (or `CLIENT_URL`). Tell the backend your live URL.
- In production the cookie is `SameSite=None; Secure`, so it works across sites (`movie-comm-system.vercel.app` to `backend-refresh.vercel.app`). Always send requests with `credentials: 'include'` (fetch) or `withCredentials: true` (axios). POST/PATCH/DELETE from a website that is not on the allowed list get `403`. Note: some browsers (Safari, Chrome with third-party cookies blocked) may still drop cross-site cookies; if logins don't stick there, use **Option B** (Bearer header).

### Interactive docs ✅
Every endpoint, with example requests and responses, is at **`/docs`** (e.g. http://localhost:5001/docs). The raw OpenAPI file is at `/docs/openapi.json`, which tools like `openapi-typescript` can turn into TypeScript types.

### Errors

Every error looks like this:

```json
{ "message": "Human-readable explanation" }
```

Validation errors (`400`) also list each bad field. Show these next to the matching form input:

```json
{
  "message": "Validation failed",
  "errors": [
    { "field": "email", "message": "Invalid email address" },
    { "field": "password", "message": "Password must be at least 8 characters" }
  ]
}
```

| Status | Meaning | What the frontend should do |
| ------ | ------- | --------------------------- |
| 400 | Bad input, or a link (token) is invalid/expired | Show `message` / field errors |
| 401 | Not logged in, wrong password, or token expired | Send the user to **Log in** |
| 403 | Logged in but not allowed (not admin, or email not verified) | Show `message` |
| 404 | Not found | Show a "not found" page |
| 409 | Already exists (e.g. email taken) | Show `message` |
| 429 | Too many attempts | Show `message`, ask the user to wait |
| 500 | Server problem | Show a generic error |

**Rate limits (production):**
- Register, login, verify email, resend verification, forgot password and reset password: **10 requests per 15 minutes per IP**.
- Posting comments/replies: **5 per minute per account**.
- Everything together: **1000 requests per 15 minutes per IP** (a safety net; normal use never gets close).

All of them return `429 { message }`, plus a `RateLimit` header saying when you can try again.

### Input rules (match these in your forms)
- **Email:** valid email; stored lowercase.
- **Password:** 8–72 characters.
- **Name:** optional, 1–100 characters.

---

## 4. Data shapes

### User ✅
```json
{
  "id": "6f1c…-uuid",
  "email": "ada@example.com",
  "name": "Ada Lovelace",
  "role": "USER",
  "isEmailVerified": false,
  "createdAt": "2026-12-09T10:00:00.000Z",
  "hasPassword": true,
  "googleLinked": false
}
```
- `role` is `"USER"` or `"ADMIN"`. `name` can be `null`.
- `hasPassword: false` means the account only uses Google. On the account page, hide "Change password" and show "Set a password" instead, which goes to Forgot password.
- `googleLinked` is `true` once the person has signed in with Google at least once.

### Movie ✅
```json
{
  "id": "uuid",
  "tmdbId": 27205,
  "title": "Inception",
  "overview": "Cobb, a skilled thief…",
  "posterPath": "/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg",
  "backdropPath": "/s3TBrRGB1iav7gFOCNx3H31MoES.jpg",
  "releaseDate": "2010-07-15",
  "runtime": 148,
  "genres": ["Action", "Science Fiction"],
  "tmdbRating": 8.4,
  "tmdbVoteCount": 38000,
  "trailer": { "site": "YouTube", "key": "YoHD9XEInc0" },
  "stats": { "watched": 120, "thumbsUp": 95, "thumbsDown": 6, "inWatchlists": 40, "comments": 18 },
  "me": { "watched": true, "recommend": "UP", "inWatchlist": false }
}
```
- `stats` and `me` are only on **`GET /movies/:id`** (not in lists). `stats.comments` counts comments and replies.
- `me` is only present when logged in. `recommend` is `"UP"`, `"DOWN"` or `null`.
- `trailer` can be `null`. In **lists** (search, popular, browse) `trailer` and `runtime` are usually `null`; they're filled in once the movie is opened with `GET /movies/:id`.
- `releaseDate`, `overview`, `posterPath`, `backdropPath`, `runtime`, `tmdbRating` can all be `null`.

**Images:** TMDB gives paths, not full URLs. Build them like this:
```
https://image.tmdb.org/t/p/w500{posterPath}       → poster
https://image.tmdb.org/t/p/w1280{backdropPath}    → background
```
**Trailer:** embed `https://www.youtube.com/embed/{trailer.key}`.

### Comment ✅
```json
{
  "id": "uuid",
  "movieId": "uuid",
  "parentId": null,
  "text": "That ending!",
  "isSpoiler": true,
  "deleted": false,
  "author": { "id": "uuid", "name": "Ada Lovelace" },
  "likes": 12,
  "likedByMe": false,
  "replyCount": 3,
  "edited": false,
  "createdAt": "2026-12-09T18:00:00.000Z",
  "updatedAt": "2026-12-09T18:00:00.000Z"
}
```
- **Replies** have `parentId` set to the top-level comment they belong to. Replies are one level deep: replying to a reply puts yours in the same thread (its `parentId` becomes the thread's top comment). Show a "Reply" button on replies too.
- `likedByMe` is only ever `true` when logged in.
- `author.name` can be `null` (name is optional at sign-up). Show something like "Anonymous".
- **Deleted comments:** a comment that has replies is kept so the thread still makes sense, with `deleted: true`, `text: null`, `author: null`, `likes: 0`. Show it as "[deleted]". Once its last reply is gone, it disappears completely. A comment without replies is removed straight away.
- `edited` is `true` once the author changed the **text** (changing only the spoiler flag doesn't count).

### Paginated lists
Lists return a `pagination` object:
```json
{ "page": 1, "limit": 20, "total": 134, "totalPages": 7 }
```

---

## 5. Endpoints

🔒 = logged in · ✅✉️ = logged in **and** email verified · 🛡️ = admin only

### Auth ✅

| Method | Path | Access | Body | Success response |
| ------ | ---- | ------ | ---- | ---------------- |
| POST | `/auth/register` | public | `{ name?, email, password }` | `201 { message, user, token }` |
| GET | `/auth/verify-email/:token` | public | – | `200 { message, user }` |
| POST | `/auth/resend-verification` | 🔒 | – | `200 { message }` |
| POST | `/auth/login` | public | `{ email, password }` | `200 { user, token }` |
| POST | `/auth/google` | public | `{ credential }` (from Google's button) | `201 { message, user, token }` new account, `200` existing |
| POST | `/auth/logout` | public | – | `200 { message }` |
| GET | `/auth/me` | 🔒 | – | `200 { user }` |
| POST | `/auth/forgot-password` | public | `{ email }` | `200 { message }` (always the same, even if the email doesn't exist) |
| POST | `/auth/reset-password/:token` | public | `{ password }` | `200 { message, user, token }` (also logs in) |
| PATCH | `/auth/change-password` | 🔒 | `{ currentPassword, newPassword }` | `200 { message, token }` (logs out other devices) |

Notes:
- After **register**, the user is logged in but **not verified**. `message` tells you whether the verification email was sent.
- Verify and reset links work **once**. Verify links expire in **24 hours**, reset links in **15 minutes**.
- After **change password**, save the new `token` if you use Option B.

### Users (admin) ✅

| Method | Path | Access | Body / query | Success response |
| ------ | ---- | ------ | ------------ | ---------------- |
| GET | `/users?page=1&limit=20&role=ADMIN` | 🛡️ | query optional | `200 { users, pagination }` |
| GET | `/users/:id` | 🛡️ | – | `200 { user }` |
| PATCH | `/users/:id/role` | 🛡️ | `{ role: "USER" \| "ADMIN" }` | `200 { message, user }` |
| DELETE | `/users/:id` | 🛡️ | – | `200 { message }` |

Admins can't change their own role or delete themselves (`400`).

### Movies ✅

Everywhere below, `:id` can be **our id** (UUID) **or a TMDB id** (e.g. `27205`). Either works.

| Method | Path | Access | Returns |
| ------ | ---- | ------ | ------- |
| GET | `/movies?search=&genre=&year=&sort=&page=` | public | `{ movies, pagination }`, 20 per page |
| GET | `/movies/genres` | public | `{ genres: ["Action", "Adventure", …] }`, for a genre filter dropdown |
| GET | `/movies/popular?page=1` | public | `{ movies, pagination }` |
| GET | `/movies/:id` | public (send your login to get `me`) | `{ movie }`, including `trailer`, `stats` and `me` |
| GET | `/movies/:id/cast` | public | `{ cast: [{ name, character, profilePath }] }`, top 10 actors |
| GET | `/movies/:id/where-to-watch?country=NG` | public | see below |

**`GET /movies` query options** (all optional):

| Option | Values | Notes |
| ------ | ------ | ----- |
| `search` | text, up to 100 chars | Searches all of TMDB by title. Results come by relevance, so `sort` is ignored |
| `genre` | a name from `/movies/genres` | Not case-sensitive. With `search`, it narrows down the current page of results |
| `year` | e.g. `2022` | Release year |
| `sort` | `popular` (default), `rating`, `newest` | Only without `search`. `rating` only includes movies with 1,000+ votes |
| `page` | 1–500 | |

Unknown genre, bad year/sort/page → `400`.

**`GET /movies/:id/where-to-watch?country=NG`** (country is a 2-letter code; default `NG`):
```json
{
  "country": "NG",
  "available": true,
  "link": "https://www.themoviedb.org/movie/550-fight-club/watch?locale=NG",
  "stream": [{ "name": "Netflix", "logoPath": "/….jpg" }],
  "free": [],
  "rent": [],
  "buy": [],
  "availableIn": ["AE", "AR", "AT", "…"],
  "source": "JustWatch"
}
```
- `stream` = included in a subscription, `free` = free (sometimes with ads), `rent` / `buy` = pay per movie.
- Provider logos use the same image URL as posters: `https://image.tmdb.org/t/p/w92{logoPath}`.
- **Data for Nigeria is thin.** Many movies have `available: false` there. Show a message like "Not listed in Nigeria — available in 107 countries" using `availableIn`, and let the user pick another country.
- Show "Data from JustWatch" next to this section (required, see section 6).

### My activity ✅

| Method | Path | Access | Body | Returns |
| ------ | ---- | ------ | ---- | ------- |
| PUT | `/movies/:id/me` | ✅✉️ | any of `{ watched: bool, recommend: "UP" \| "DOWN" \| null, inWatchlist: bool }` | `{ me, stats }` |
| GET | `/me/watchlist?page=1&limit=20` | 🔒 | – | `{ movies, pagination }`, most recently added first |
| GET | `/me/watched?page=1&limit=20` | 🔒 | – | `{ movies, pagination }`, most recently watched first |

Each movie in `/me/...` lists includes its `me`. `limit` is 1–50.

**Send only what changed.** Examples:

| Button | Body |
| ------ | ---- |
| ➕ Add to watchlist | `{ "inWatchlist": true }` |
| ➖ Remove from watchlist | `{ "inWatchlist": false }` |
| ✔️ Mark watched | `{ "watched": true }` |
| 👍 / 👎 | `{ "recommend": "UP" }` / `{ "recommend": "DOWN" }` |
| Remove my 👍 | `{ "recommend": null }` |

**Rules the server applies** (update your UI from the returned `me`):
- A 👍 or 👎 also marks the movie as **watched**.
- Un-marking watched (`{ "watched": false }`) also removes your 👍/👎.
- Marking as watched **removes it from your watchlist** (unless you also send `inWatchlist`).
- `{ "watched": false, "recommend": "UP" }` → `400`.
- Unverified users get `403` with a message telling them to verify their email. Show the "verify your email" banner.

The response's `stats` are the movie's new totals, so you can update the counts right away.

### Trending ✅

| Method | Path | Access | Returns |
| ------ | ---- | ------ | ------- |
| GET | `/trending/worldwide?window=week&page=1` | public | `{ window, movies, pagination }`. TMDB's trending; `window` = `day` or `week` (default) |
| GET | `/trending/here?days=7&limit=20` | public | `{ days, scoring, movies }`. Our users' activity in the last `days` (1–30) |
| GET | `/movies/most-recommended?minVotes=3&limit=20` | public | `{ minVotes, movies }`. Highest 👍 rate among our users |

**Trending here.** Each movie gets a `trending` object:
```json
{ "...movie fields": "…", "trending": { "score": 24, "watched": 4, "thumbsUp": 4, "thumbsDown": 0, "watchlisted": 0, "comments": 2 } }
```
Score = 👍 × 3 + watched × 2 + comment × 2 + 👎 × 1 + added to watchlist × 1 (returned as `scoring`). Ties go to the movie with more 👍. Deleted comments don't count.
- Returns an **empty list** when nobody has done anything recently. Show *Trending worldwide* instead, or hide the section.
- Updates every 5 minutes (cached).

**Most recommended.** Each movie gets a `recommendation` object:
```json
{ "...movie fields": "…", "recommendation": { "thumbsUp": 95, "thumbsDown": 5, "percent": 95 } }
```
- Only movies with at least `minVotes` 👍/👎 (default 3), so one lucky 👍 doesn't top the chart.
- Ranked fairly: 95 👍 out of 100 beats 1 out of 1, even though 100% > 95%. Show `percent` and the vote count, e.g. "95% recommend · 100 votes".

### Discussion ✅

| Method | Path | Access | Body | Returns |
| ------ | ---- | ------ | ---- | ------- |
| GET | `/movies/:id/comments?sort=newest|top&page=1&limit=20` | public | – | `{ comments, pagination }`: top-level comments only |
| POST | `/movies/:id/comments` | ✅✉️ | `{ text, isSpoiler?, parentId? }` | `201 { comment }` |
| GET | `/comments/:id` | public | – | `{ comment }` (e.g. for a shared link) |
| GET | `/comments/:id/replies?page=1&limit=20` | public | – | `{ comments, pagination }`: oldest first |
| PATCH | `/comments/:id` | ✅✉️ (author only) | `{ text?, isSpoiler? }` | `{ comment }` |
| DELETE | `/comments/:id` | 🔒 (author or 🛡️) | – | `{ message }` |
| POST | `/comments/:id/like` | ✅✉️ | – | `{ likes, likedByMe: true }` |
| DELETE | `/comments/:id/like` | ✅✉️ | – | `{ likes, likedByMe: false }` |

- **Loading a movie's discussion:** get the top-level comments, then for each comment with `replyCount > 0` show a "View N replies" button that calls `/comments/:id/replies`.
- `sort=top` = most liked first. `newest` is the default. `limit` is at most 50.
- `text` is 1–2000 characters (spaces at the ends are trimmed). `isSpoiler` defaults to `false`. Send `parentId` to reply.
- **Posting too fast:** at most 5 comments/replies per minute per account. More returns `429 { message }`.
- Liking and unliking are safe to repeat (liking twice still means one like). You can like your own comment.
- Admins can delete any comment but **can't edit** other people's words.
- Errors: `404` comment or movie not found (or already deleted), `403` not yours / email not verified, `400` replying in a deleted thread or invalid text.

------ | ---- | ------ | ---- | ------- |
| GET | `/movies/:id/comments?sort=newest\|top&page=` | public | – | `{ comments, pagination }` (top-level only) |
| GET | `/comments/:id/replies?page=` | public | – | `{ comments, pagination }` |
| POST | `/movies/:id/comments` | ✅✉️ | `{ text, isSpoiler?, parentId? }` | `201 { comment }` |
| PATCH | `/comments/:id` | ✅✉️ (author) | `{ text?, isSpoiler? }` | `{ comment }` |
| DELETE | `/comments/:id` | 🔒 (author or 🛡️) | – | `{ message }` |
| POST | `/comments/:id/like` | ✅✉️ | – | `{ likes, likedByMe: true }` |
| DELETE | `/comments/:id/like` | ✅✉️ | – | `{ likes, likedByMe: false }` |

---

## 6. Required credits (legal)

Because movie data comes from TMDB, the frontend **must**:
- Show the TMDB logo and this sentence somewhere visible (an About page or footer is fine):
  *"This product uses the TMDB API but is not endorsed or certified by TMDB."*
- On "where to watch" sections, credit **JustWatch** as the source.

---

## 7. Keeping this document up to date

When a 🚧 feature is built, the backend changes its status to ✅ here and corrects any response shapes that changed. If something here doesn't match what the API actually returns, the API is right. Report the difference so this file gets fixed.
