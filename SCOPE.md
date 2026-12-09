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
| Watched / recommend / watchlist | Mark as watched, 👍 / 👎, save for later | 🚧 Phase 4 |
| Trending | *Trending worldwide* (TMDB) and *Trending here* (our users this week) | 🚧 Phase 5 |
| Discussion | Comments, one level of replies, likes, spoiler tag | 🚧 Phase 6 |
| Admin | Manage users and roles, remove comments | ✅ users · 🚧 comments |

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
| Home | `/` | Popular ✅, Trending worldwide 🚧, Trending here 🚧 | partly ✅ |
| Browse / search | `/movies?search=&genre=&year=&sort=&page=` | `GET /movies`, `GET /movies/genres` | ✅ |
| Movie page | `/movies/:id` | Details, trailer, cast, where to watch ✅ · counts, my actions, comments 🚧 | partly ✅ |
| Register | `/register` | `POST /auth/register` | ✅ |
| Log in | `/login` | `POST /auth/login` | ✅ |
| **Verify email** | `/verify-email/:token` | `GET /auth/verify-email/:token` | ✅ **required: emails link here** |
| Forgot password | `/forgot-password` | `POST /auth/forgot-password` | ✅ |
| **Reset password** | `/reset-password/:token` | `POST /auth/reset-password/:token` | ✅ **required: emails link here** |
| My account | `/account` | `GET /auth/me`, change password, resend verification | ✅ |
| My watchlist / watched | `/me/watchlist`, `/me/watched` | 🚧 Phase 4 | 🚧 |
| Admin: users | `/admin/users` | `/users` endpoints | ✅ |

> The two **bold** pages must exist with exactly those paths: the backend emails links to `CLIENT_URL/verify-email/<token>` and `CLIENT_URL/reset-password/<token>`. Set `CLIENT_URL` in the backend `.env` to the frontend's address (for example `http://localhost:3000`).

### UI hints
- Show a **"Please verify your email"** banner when `user.isEmailVerified` is `false`, with a "Resend email" button.
- Hide the **Admin** menu unless `user.role === "ADMIN"`. The backend enforces this anyway; the frontend check is just for looks.
- Hide spoiler comments behind a "Show spoiler" click.

---

## 3. Connecting to the API

| | |
| --- | --- |
| Base URL (local) | `http://localhost:5001` |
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

> ⚠️ **CORS is not set up yet** (Phase 7). Until it is, a frontend on a different port can't call the API from the browser. Ask for it to be added, with the frontend URL, when you start the frontend.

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

**Rate limit:** register, login, verify email, resend verification, forgot password and reset password allow **10 requests per 15 minutes per IP** in production.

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
  "createdAt": "2026-12-09T10:00:00.000Z"
}
```
`role` is `"USER"` or `"ADMIN"`. `name` can be `null`.

### Movie ✅ (except `stats` and `me` 🚧 Phase 4)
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
  "stats": { "watched": 120, "thumbsUp": 95, "thumbsDown": 6, "comments": 14 },
  "me": { "watched": true, "recommend": "UP", "inWatchlist": false }
}
```
- `me` is only present when logged in. `recommend` is `"UP"`, `"DOWN"` or `null`.
- `trailer` can be `null`. In **lists** (search, popular, browse) `trailer` and `runtime` are usually `null`; they're filled in once the movie is opened with `GET /movies/:id`.
- `releaseDate`, `overview`, `posterPath`, `backdropPath`, `runtime`, `tmdbRating` can all be `null`.

**Images:** TMDB gives paths, not full URLs. Build them like this:
```
https://image.tmdb.org/t/p/w500{posterPath}       → poster
https://image.tmdb.org/t/p/w1280{backdropPath}    → background
```
**Trailer:** embed `https://www.youtube.com/embed/{trailer.key}`.

### Comment 🚧
```json
{
  "id": "uuid",
  "text": "That ending!",
  "isSpoiler": true,
  "author": { "id": "uuid", "name": "Ada Lovelace" },
  "likes": 12,
  "likedByMe": false,
  "replyCount": 3,
  "parentId": null,
  "createdAt": "…",
  "updatedAt": "…"
}
```
Replies have `parentId` set to the comment they reply to. Replies can't have replies (one level only).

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
| GET | `/movies/:id` | public | `{ movie }`, including `trailer` |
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

### My activity 🚧 (Phase 4)

| Method | Path | Access | Body | Returns |
| ------ | ---- | ------ | ---- | ------- |
| PUT | `/movies/:id/me` | ✅✉️ | any of `{ watched, recommend, inWatchlist }` | `{ me, stats }` |
| GET | `/me/watchlist?page=` | 🔒 | – | `{ movies, pagination }` |
| GET | `/me/watched?page=` | 🔒 | – | `{ movies, pagination }` |

### Trending 🚧 (Phase 5)

| Method | Path | Access | Returns |
| ------ | ---- | ------ | ------- |
| GET | `/trending/worldwide` | public | `{ movies }` (from TMDB, this week) |
| GET | `/trending/here` | public | `{ movies }` (our users' activity this week) |
| GET | `/movies/most-recommended` | public | `{ movies }` |

### Discussion 🚧 (Phase 6)

| Method | Path | Access | Body | Returns |
| ------ | ---- | ------ | ---- | ------- |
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
