// Request validation rules (zod schemas)
import { describe, expect, it } from 'vitest';
import { registerSchema } from '../../src/validators/authValidators.js';
import { listMoviesQuerySchema, myMovieSchema } from '../../src/validators/movieValidators.js';
import { createCommentSchema, updateCommentSchema } from '../../src/validators/commentValidators.js';

const valid = (schema, data) => schema.safeParse(data).success;

describe('registerSchema', () => {
  it('normalises the email and ignores a role', () => {
    const parsed = registerSchema.parse({ email: '  Ada@Example.COM ', password: 'supersecret123', role: 'ADMIN' });
    expect(parsed).toEqual({ email: 'ada@example.com', password: 'supersecret123' });
  });

  it('rejects short passwords and bad emails', () => {
    expect(valid(registerSchema, { email: 'ada@example.com', password: 'short' })).toBe(false);
    expect(valid(registerSchema, { email: 'not-an-email', password: 'supersecret123' })).toBe(false);
  });
});

describe('listMoviesQuerySchema', () => {
  it('turns query strings into numbers and treats empty as missing', () => {
    expect(listMoviesQuerySchema.parse({ year: '2010', page: '2', search: '' })).toEqual({ year: 2010, page: 2 });
  });

  it('rejects unknown sorts and pages past 500', () => {
    expect(valid(listMoviesQuerySchema, { sort: 'best' })).toBe(false);
    expect(valid(listMoviesQuerySchema, { page: '501' })).toBe(false);
  });
});

describe('myMovieSchema', () => {
  it('accepts any of the three fields, and null to clear a recommendation', () => {
    expect(valid(myMovieSchema, { watched: true })).toBe(true);
    expect(valid(myMovieSchema, { recommend: null })).toBe(true);
  });

  it('rejects empty bodies, unknown fields and wrong types', () => {
    expect(valid(myMovieSchema, {})).toBe(false);
    expect(valid(myMovieSchema, { rating: 5 })).toBe(false);
    expect(valid(myMovieSchema, { watched: 'yes' })).toBe(false);
    expect(valid(myMovieSchema, { recommend: 'MAYBE' })).toBe(false);
  });
});

describe('comment schemas', () => {
  it('trims text and defaults isSpoiler to false', () => {
    expect(createCommentSchema.parse({ text: '  hi  ' })).toEqual({ text: 'hi', isSpoiler: false });
  });

  it('rejects blank, too long, bad parentId and extra fields', () => {
    expect(valid(createCommentSchema, { text: '   ' })).toBe(false);
    expect(valid(createCommentSchema, { text: 'x'.repeat(2001) })).toBe(false);
    expect(valid(createCommentSchema, { text: 'hi', parentId: '123' })).toBe(false);
    expect(valid(createCommentSchema, { text: 'hi', likes: 9 })).toBe(false);
  });

  it('needs something to update', () => {
    expect(valid(updateCommentSchema, {})).toBe(false);
    expect(valid(updateCommentSchema, { isSpoiler: true })).toBe(true);
  });
});
