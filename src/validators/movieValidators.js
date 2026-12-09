import { z } from 'zod';

// "?search=" (empty) should mean "not given", not "search for nothing"
const optional = (schema) => z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const page = z.coerce.number().int().min(1).max(500, 'Page must be 500 or less').default(1);

// GET /movies?search=&genre=&year=&sort=&page=
const listMoviesQuerySchema = z.object({
  search: optional(z.string().trim().min(1).max(100, 'Search must be 100 characters or less')),
  genre: optional(z.string().trim().max(50)),
  year: optional(
    z.coerce.number().int().min(1874, 'Year is too early').max(new Date().getFullYear() + 5, 'Year is too far ahead')
  ),
  sort: optional(z.enum(['popular', 'rating', 'newest'], { message: 'Sort must be popular, rating or newest' })),
  page,
});

// GET /movies/popular?page=
const pageQuerySchema = z.object({ page });

// GET /movies/:id/where-to-watch?country=NG
const countryQuerySchema = z.object({
  country: optional(
    z
      .string()
      .regex(/^[A-Za-z]{2}$/, 'Country must be a 2-letter code, like NG or US')
      .transform((code) => code.toUpperCase())
  ),
});

// PUT /movies/:id/me   body: any of { watched, recommend, inWatchlist }
const myMovieSchema = z
  .object({
    watched: z.boolean({ message: 'watched must be true or false' }).optional(),
    recommend: z.enum(['UP', 'DOWN'], { message: 'recommend must be "UP", "DOWN" or null' }).nullable().optional(),
    inWatchlist: z.boolean({ message: 'inWatchlist must be true or false' }).optional(),
  })
  .strict('Only watched, recommend and inWatchlist can be set')
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Send at least one of watched, recommend, inWatchlist',
  });

// GET /me/watchlist, /me/watched
const myListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50, 'Limit must be 50 or less').default(20),
});

// GET /trending/worldwide?window=week&page=1
const trendingWorldwideQuerySchema = z.object({
  window: optional(z.enum(['day', 'week'], { message: 'window must be day or week' })),
  page,
});

const limit = z.coerce.number().int().min(1).max(50, 'Limit must be 50 or less').default(20);

// GET /trending/here?days=7&limit=20
const trendingHereQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(30, 'days must be 30 or less').default(7),
  limit,
});

// GET /movies/most-recommended?minVotes=3&limit=20
const mostRecommendedQuerySchema = z.object({
  minVotes: z.coerce.number().int().min(1).max(1000).default(3),
  limit,
});

export {
  listMoviesQuerySchema,
  pageQuerySchema,
  countryQuerySchema,
  myMovieSchema,
  myListQuerySchema,
  trendingWorldwideQuerySchema,
  trendingHereQuerySchema,
  mostRecommendedQuerySchema,
};
