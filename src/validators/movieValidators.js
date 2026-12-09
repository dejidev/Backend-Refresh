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

export { listMoviesQuerySchema, pageQuerySchema, countryQuerySchema };
