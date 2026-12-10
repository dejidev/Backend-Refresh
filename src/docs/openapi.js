// OpenAPI 3 description of the API, shown at /docs (Swagger UI) and served raw at /docs/openapi.json.
// Written by hand: when you add or change a route, update it here too.
// Small helpers below keep each endpoint to a few lines.

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ content: { 'application/json': { schema } } });
const obj = (properties, required) => ({ type: 'object', properties, ...(required && { required }) });
const arr = (items) => ({ type: 'array', items });
const str = (extra = {}) => ({ type: 'string', ...extra });
const int = (extra = {}) => ({ type: 'integer', ...extra });
const bool = { type: 'boolean' };

const ok = (description, schema) => ({ description, ...(schema && json(schema)) });
const err = (description) => ({ description, ...json(ref('Error')) });
const E = {
  400: err('Invalid input (see `errors`)'),
  401: err('Not logged in, or token invalid / expired'),
  403: err('Not allowed (wrong role, not the author, or email not verified)'),
  404: err('Not found'),
  429: err('Too many requests'),
  502: err('TMDB could not be reached'),
};

// Path & query parameters
const pathParam = (name, description) => ({ name, in: 'path', required: true, schema: str(), description });
const query = (name, schema, description) => ({ name, in: 'query', schema, ...(description && { description }) });
const movieId = pathParam('id', 'Our movie UUID **or** a TMDB id, e.g. `27205` (Inception)');
const commentId = pathParam('id', 'Comment UUID');
const pageQ = query('page', int({ minimum: 1, default: 1 }));
const limitQ = query('limit', int({ minimum: 1, maximum: 50, default: 20 }));

// Security requirements
const loggedIn = [{ bearerAuth: [] }, { cookieAuth: [] }];
const VERIFIED = '\n\n🔒 Logged in **and** email verified.';
const ADMIN = '\n\n🛡️ Admins only.';

const op = (tag, summary, { description, params, body, responses, secure = false }) => ({
  tags: [tag],
  summary,
  ...(description && { description }),
  ...(params && { parameters: params }),
  ...(body && { requestBody: { required: true, ...json(body) } }),
  ...(secure && { security: loggedIn }),
  responses,
});

const moviesPage = obj({ movies: arr(ref('Movie')), pagination: ref('Pagination') });
const commentsPage = obj({ comments: arr(ref('Comment')), pagination: ref('Pagination') });
const message = obj({ message: str() });
const userAndToken = obj({ message: str(), user: ref('User'), token: str() });

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Backend Refresh API',
    version: '1.0.0',
    description:
      'A movie community API: discover movies (data from TMDB), watch trailers, see where to watch legally, ' +
      'mark watched / 👍👎 / watchlist, see what is trending, and discuss movies.\n\n' +
      '**Logging in:** call `POST /auth/login`, copy the `token`, click **Authorize** and paste it. ' +
      'Browsers can use the httpOnly `jwt` cookie instead (set automatically on login).\n\n' +
      'This product uses the TMDB API but is not endorsed or certified by TMDB. Where-to-watch data: JustWatch.',
  },
  servers: [{ url: '/', description: 'This server' }],
  tags: [
    { name: 'Auth', description: 'Accounts, login, email verification, passwords' },
    { name: 'Movies', description: 'Search, browse, details, cast, where to watch' },
    { name: 'My movies', description: 'Watched, 👍👎, watchlist' },
    { name: 'Trending', description: 'Trending worldwide (TMDB) and here (our users)' },
    { name: 'Discussion', description: 'Comments, replies, likes' },
    { name: 'Admin', description: 'User management' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'jwt' },
    },
    schemas: {
      Error: obj({
        message: str({ example: 'Validation failed' }),
        errors: arr(obj({ field: str({ example: 'email' }), message: str({ example: 'Invalid email address' }) })),
      }),
      Pagination: obj({ page: int(), limit: int(), total: int(), totalPages: int() }),
      User: obj({
        id: str({ format: 'uuid' }),
        email: str({ format: 'email' }),
        name: str({ nullable: true }),
        role: str({ enum: ['USER', 'ADMIN'] }),
        isEmailVerified: bool,
        createdAt: str({ format: 'date-time' }),
        hasPassword: { ...bool, description: 'false for accounts that only use Google sign-in' },
        googleLinked: { ...bool, description: 'true once the person has signed in with Google' },
      }),
      Movie: obj({
        id: str({ format: 'uuid' }),
        tmdbId: int({ example: 27205 }),
        title: str({ example: 'Inception' }),
        overview: str({ nullable: true }),
        posterPath: str({ nullable: true, example: '/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg', description: 'Prefix with https://image.tmdb.org/t/p/w500' }),
        backdropPath: str({ nullable: true }),
        releaseDate: str({ format: 'date', nullable: true, example: '2010-07-15' }),
        runtime: int({ nullable: true, example: 148 }),
        genres: arr(str({ example: 'Action' })),
        tmdbRating: { type: 'number', nullable: true, example: 8.4 },
        tmdbVoteCount: int({ nullable: true }),
        trailer: { ...obj({ site: str({ example: 'YouTube' }), key: str({ example: 'YoHD9XEInc0' }) }), nullable: true },
      }),
      MovieStats: obj({ watched: int(), thumbsUp: int(), thumbsDown: int(), inWatchlists: int(), comments: int() }),
      MyStatus: obj({ watched: bool, recommend: str({ enum: ['UP', 'DOWN'], nullable: true }), inWatchlist: bool }),
      Comment: obj({
        id: str({ format: 'uuid' }),
        movieId: str({ format: 'uuid' }),
        parentId: str({ format: 'uuid', nullable: true, description: 'Set on replies: the top-level comment of the thread' }),
        text: str({ nullable: true, description: 'null when deleted' }),
        isSpoiler: bool,
        deleted: { ...bool, description: 'Kept as "[deleted]" because it has replies' },
        author: { ...obj({ id: str(), name: str({ nullable: true }) }), nullable: true },
        likes: int(),
        likedByMe: bool,
        replyCount: int(),
        edited: bool,
        createdAt: str({ format: 'date-time' }),
        updatedAt: str({ format: 'date-time' }),
      }),
      Provider: obj({ name: str({ example: 'Netflix' }), logoPath: str({ nullable: true }) }),
    },
  },
  paths: {
    // ---------- Auth ----------
    '/auth/register': {
      post: op('Auth', 'Create an account', {
        description: 'Sends a verification email. Everyone signs up as USER.',
        body: obj({ name: str({ example: 'Ada Lovelace' }), email: str({ example: 'ada@example.com' }), password: str({ minLength: 8, maxLength: 72, example: 'supersecret123' }) }, ['email', 'password']),
        responses: { 201: ok('Created and logged in', userAndToken), 400: E[400], 409: err('Email already registered'), 429: E[429] },
      }),
    },
    '/auth/verify-email/{token}': {
      get: op('Auth', 'Verify email (link from the email)', {
        params: [pathParam('token', 'Token from the email link')],
        responses: { 200: ok('Verified', obj({ message: str(), user: ref('User') })), 400: err('Link invalid or expired') },
      }),
    },
    '/auth/resend-verification': {
      post: op('Auth', 'Send the verification email again', {
        secure: true,
        responses: { 200: ok('Sent', message), 400: err('Already verified'), 401: E[401], 429: E[429] },
      }),
    },
    '/auth/login': {
      post: op('Auth', 'Log in', {
        description: 'Returns a token and also sets the httpOnly `jwt` cookie.',
        body: obj({ email: str({ example: 'ada@example.com' }), password: str({ example: 'supersecret123' }) }, ['email', 'password']),
        responses: { 200: ok('Logged in', obj({ user: ref('User'), token: str() })), 400: E[400], 401: err('Wrong email or password, or the account only uses Google sign-in'), 429: E[429] },
      }),
    },
    '/auth/google': {
      post: op('Auth', 'Sign in / sign up with Google', {
        description:
          'Send the `credential` that Google\'s "Sign in with Google" button gives the frontend. ' +
          'New people get an account that is already email-verified (no password). If the email already has an ' +
          'account, Google is linked to it. Answers like /auth/login (token + cookie).\n\n' +
          'To try it without a frontend, open **/dev/google-login** (development only).',
        body: obj({ credential: str({ description: 'ID token from Google Identity Services' }) }, ['credential']),
        responses: {
          200: ok('Logged in (existing account)', userAndToken),
          201: ok('Account created', userAndToken),
          400: E[400],
          401: err('Google could not confirm this sign-in'),
          429: E[429],
        },
      }),
    },
    '/auth/logout': {
      post: op('Auth', 'Log out (clears the cookie)', { responses: { 200: ok('Logged out', message) } }),
    },
    '/auth/me': {
      get: op('Auth', 'My account', { secure: true, responses: { 200: ok('You', obj({ user: ref('User') })), 401: E[401] } }),
    },
    '/auth/forgot-password': {
      post: op('Auth', 'Email a password reset link', {
        description: 'Always returns the same message, so nobody can find out which emails have accounts.',
        body: obj({ email: str() }, ['email']),
        responses: { 200: ok('Same answer either way', message), 400: E[400], 429: E[429] },
      }),
    },
    '/auth/reset-password/{token}': {
      post: op('Auth', 'Set a new password (link from the email)', {
        params: [pathParam('token', 'Token from the email link')],
        body: obj({ password: str({ minLength: 8, maxLength: 72 }) }, ['password']),
        responses: { 200: ok('Reset and logged in', userAndToken), 400: err('Link invalid or expired'), 429: E[429] },
      }),
    },
    '/auth/change-password': {
      patch: op('Auth', 'Change my password', {
        description: 'Logs out every other device (older tokens stop working).',
        secure: true,
        body: obj({ currentPassword: str(), newPassword: str({ minLength: 8, maxLength: 72 }) }, ['currentPassword', 'newPassword']),
        responses: { 200: ok('Changed; use the new token', obj({ message: str(), token: str() })), 400: err('Invalid input, or the account has no password yet (use Forgot password)'), 401: err('Current password is wrong') },
      }),
    },

    // ---------- Movies ----------
    '/movies': {
      get: op('Movies', 'Search or browse movies', {
        description: 'With `search`: searches titles. Without: browses the whole TMDB catalogue.',
        params: [
          query('search', str({ maxLength: 100 }), 'Title to search for'),
          query('genre', str(), 'A name from /movies/genres, e.g. Action'),
          query('year', int({ minimum: 1874 })),
          query('sort', str({ enum: ['popular', 'rating', 'newest'] }), 'Ignored when searching'),
          query('page', int({ minimum: 1, maximum: 500, default: 1 })),
        ],
        responses: { 200: ok('A page of movies (20)', moviesPage), 400: E[400], 502: E[502] },
      }),
    },
    '/movies/genres': {
      get: op('Movies', 'All genre names', { responses: { 200: ok('Genres', obj({ genres: arr(str()) })) } }),
    },
    '/movies/popular': {
      get: op('Movies', 'Popular right now (TMDB)', {
        params: [query('page', int({ minimum: 1, maximum: 500, default: 1 }))],
        responses: { 200: ok('A page of movies', moviesPage), 502: E[502] },
      }),
    },
    '/movies/most-recommended': {
      get: op('Trending', 'Most 👍 by our users', {
        description: 'Ranked by Wilson score, so 95 👍 of 100 beats 1 of 1.',
        params: [query('minVotes', int({ minimum: 1, default: 3 }), 'Ignore movies with fewer 👍/👎'), limitQ],
        responses: {
          200: ok('Movies', obj({
            minVotes: int(),
            movies: arr({ allOf: [ref('Movie'), obj({ recommendation: obj({ thumbsUp: int(), thumbsDown: int(), percent: int() }) })] }),
          })),
        },
      }),
    },
    '/movies/{id}': {
      get: op('Movies', 'One movie, with our users\' stats', {
        description: '`me` (your own status) is included when you send a token.',
        params: [movieId],
        responses: {
          200: ok('The movie', obj({ movie: { allOf: [ref('Movie'), obj({ stats: ref('MovieStats'), me: ref('MyStatus') })] } })),
          404: E[404],
          502: E[502],
        },
      }),
    },
    '/movies/{id}/cast': {
      get: op('Movies', 'Top 10 cast', {
        params: [movieId],
        responses: { 200: ok('Cast', obj({ cast: arr(obj({ name: str(), character: str({ nullable: true }), profilePath: str({ nullable: true }) })) })), 404: E[404] },
      }),
    },
    '/movies/{id}/where-to-watch': {
      get: op('Movies', 'Legal places to watch, by country', {
        description: 'Data from JustWatch (credit them). `available: false` means nothing is known for that country; see `availableIn`.',
        params: [movieId, query('country', str({ pattern: '^[A-Za-z]{2}$', example: 'NG' }), '2-letter country code (default NG)')],
        responses: {
          200: ok('Options', obj({
            country: str(), available: bool, link: str({ nullable: true }),
            stream: arr(ref('Provider')), free: arr(ref('Provider')), rent: arr(ref('Provider')), buy: arr(ref('Provider')),
            availableIn: arr(str()), source: str({ example: 'JustWatch' }),
          })),
          400: E[400], 404: E[404],
        },
      }),
    },

    // ---------- My movies ----------
    '/movies/{id}/me': {
      put: op('My movies', 'Set watched / 👍👎 / watchlist', {
        description: 'Send any of the fields. 👍/👎 also marks it watched; un-watching removes your 👍/👎; watching removes it from your watchlist.' + VERIFIED,
        secure: true,
        params: [movieId],
        body: obj({ watched: bool, recommend: str({ enum: ['UP', 'DOWN'], nullable: true }), inWatchlist: bool }),
        responses: { 200: ok('Your status and the new counts', obj({ me: ref('MyStatus'), stats: ref('MovieStats') })), 400: E[400], 401: E[401], 403: E[403], 404: E[404] },
      }),
    },
    '/me/watchlist': {
      get: op('My movies', 'My watchlist (newest first)', {
        secure: true, params: [pageQ, limitQ],
        responses: { 200: ok('Movies with `me`', moviesPage), 401: E[401] },
      }),
    },
    '/me/watched': {
      get: op('My movies', 'Movies I watched (newest first)', {
        secure: true, params: [pageQ, limitQ],
        responses: { 200: ok('Movies with `me`', moviesPage), 401: E[401] },
      }),
    },

    // ---------- Trending ----------
    '/trending/worldwide': {
      get: op('Trending', 'Trending on TMDB', {
        params: [query('window', str({ enum: ['day', 'week'], default: 'week' })), query('page', int({ minimum: 1, maximum: 500, default: 1 }))],
        responses: { 200: ok('Movies', { allOf: [moviesPage, obj({ window: str() })] }), 400: E[400], 502: E[502] },
      }),
    },
    '/trending/here': {
      get: op('Trending', 'Trending among our users', {
        description: 'Score = 👍×3 + watched×2 + comment×2 + 👎×1 + watchlist×1, over the last `days`. Can be empty.',
        params: [query('days', int({ minimum: 1, maximum: 30, default: 7 })), limitQ],
        responses: {
          200: ok('Movies', obj({
            days: int(),
            scoring: obj({ thumbsUp: int(), watched: int(), comments: int(), thumbsDown: int(), watchlisted: int() }),
            movies: arr({ allOf: [ref('Movie'), obj({ trending: obj({ score: int(), watched: int(), thumbsUp: int(), thumbsDown: int(), watchlisted: int(), comments: int() }) })] }),
          })),
          400: E[400],
        },
      }),
    },

    // ---------- Discussion ----------
    '/movies/{id}/comments': {
      get: op('Discussion', 'A movie\'s comments (top-level only)', {
        description: 'Load replies with /comments/{id}/replies. `likedByMe` is filled in when you send a token.',
        params: [movieId, query('sort', str({ enum: ['newest', 'top'], default: 'newest' })), pageQ, limitQ],
        responses: { 200: ok('Comments', commentsPage), 400: E[400], 404: E[404] },
      }),
      post: op('Discussion', 'Comment, or reply (send parentId)', {
        description: 'Replying to a reply puts yours in the same thread. At most 5 per minute in production.' + VERIFIED,
        secure: true,
        params: [movieId],
        body: obj({ text: str({ minLength: 1, maxLength: 2000, example: 'That ending!' }), isSpoiler: { ...bool, default: false }, parentId: str({ format: 'uuid', nullable: true }) }, ['text']),
        responses: { 201: ok('Created', obj({ comment: ref('Comment') })), 400: E[400], 401: E[401], 403: E[403], 404: E[404], 429: E[429] },
      }),
    },
    '/comments/{id}': {
      get: op('Discussion', 'One comment', { params: [commentId], responses: { 200: ok('The comment', obj({ comment: ref('Comment') })), 404: E[404] } }),
      patch: op('Discussion', 'Edit my comment', {
        description: 'Authors only.' + VERIFIED,
        secure: true,
        params: [commentId],
        body: obj({ text: str({ minLength: 1, maxLength: 2000 }), isSpoiler: bool }),
        responses: { 200: ok('Updated', obj({ comment: ref('Comment') })), 400: E[400], 401: E[401], 403: E[403], 404: E[404] },
      }),
      delete: op('Discussion', 'Delete a comment (author or admin)', {
        description: 'A comment with replies is kept as "[deleted]"; otherwise it is removed.',
        secure: true,
        params: [commentId],
        responses: { 200: ok('Deleted', message), 401: E[401], 403: E[403], 404: E[404] },
      }),
    },
    '/comments/{id}/replies': {
      get: op('Discussion', 'Replies to a comment (oldest first)', {
        params: [commentId, pageQ, limitQ],
        responses: { 200: ok('Replies', commentsPage), 404: E[404] },
      }),
    },
    '/comments/{id}/like': {
      post: op('Discussion', 'Like', { description: VERIFIED.trim(), secure: true, params: [commentId], responses: { 200: ok('Liked', obj({ likes: int(), likedByMe: bool })), 401: E[401], 403: E[403], 404: E[404] } }),
      delete: op('Discussion', 'Unlike', { description: VERIFIED.trim(), secure: true, params: [commentId], responses: { 200: ok('Unliked', obj({ likes: int(), likedByMe: bool })), 401: E[401], 403: E[403], 404: E[404] } }),
    },

    // ---------- Admin ----------
    '/users': {
      get: op('Admin', 'List users', {
        description: ADMIN.trim(),
        secure: true,
        params: [pageQ, query('limit', int({ minimum: 1, maximum: 100, default: 20 })), query('role', str({ enum: ['USER', 'ADMIN'] }))],
        responses: { 200: ok('Users', obj({ users: arr(ref('User')), pagination: ref('Pagination') })), 401: E[401], 403: E[403] },
      }),
    },
    '/users/{id}': {
      get: op('Admin', 'One user', { description: ADMIN.trim(), secure: true, params: [pathParam('id', 'User UUID')], responses: { 200: ok('The user', obj({ user: ref('User') })), 401: E[401], 403: E[403], 404: E[404] } }),
      delete: op('Admin', 'Delete a user', {
        description: 'Also deletes their comments, likes and movie activity. You cannot delete yourself.' + ADMIN,
        secure: true, params: [pathParam('id', 'User UUID')],
        responses: { 200: ok('Deleted', message), 400: err('That is you'), 401: E[401], 403: E[403], 404: E[404] },
      }),
    },
    '/users/{id}/role': {
      patch: op('Admin', 'Change a user\'s role', {
        description: 'You cannot change your own role.' + ADMIN,
        secure: true, params: [pathParam('id', 'User UUID')],
        body: obj({ role: str({ enum: ['USER', 'ADMIN'] }) }, ['role']),
        responses: { 200: ok('Updated', obj({ message: str(), user: ref('User') })), 400: E[400], 401: E[401], 403: E[403], 404: E[404] },
      }),
    },
  },
};

export { openApiSpec };