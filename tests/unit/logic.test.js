// Pure functions: no database, no network.
import { describe, expect, it, vi } from 'vitest';
import { wilsonScore } from '../../src/services/trendingService.js';
import { pickTrailerKey, toMovieData } from '../../src/services/tmdb.js';
import { parseMovieId } from '../../src/services/movieService.js';
import { createCache } from '../../src/utils/memoryCache.js';

describe('wilsonScore', () => {
  it('is 0 with no votes', () => {
    expect(wilsonScore(0, 0)).toBe(0);
  });

  it('ranks many good votes above a few perfect ones', () => {
    expect(wilsonScore(95, 100)).toBeGreaterThan(wilsonScore(1, 1));
    expect(wilsonScore(95, 100)).toBeGreaterThan(wilsonScore(4, 4));
  });

  it('stays between 0 and 1', () => {
    for (const [up, total] of [[0, 10], [10, 10], [5, 10], [1, 1000]]) {
      const score = wilsonScore(up, total);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(1);
    }
  });
});

describe('pickTrailerKey', () => {
  const video = (key, type, official = false, site = 'YouTube') => ({ key, type, official, site });

  it('prefers an official YouTube trailer', () => {
    const videos = { results: [video('teaser', 'Teaser'), video('fan', 'Trailer'), video('official', 'Trailer', true)] };
    expect(pickTrailerKey(videos)).toBe('official');
  });

  it('falls back to any trailer, then a teaser', () => {
    expect(pickTrailerKey({ results: [video('teaser', 'Teaser'), video('t', 'Trailer')] })).toBe('t');
    expect(pickTrailerKey({ results: [video('teaser', 'Teaser')] })).toBe('teaser');
  });

  it('ignores other sites and handles nothing', () => {
    expect(pickTrailerKey({ results: [video('v', 'Trailer', true, 'Vimeo')] })).toBeNull();
    expect(pickTrailerKey(undefined)).toBeNull();
  });
});

describe('toMovieData', () => {
  it('maps a TMDB details response', () => {
    const data = toMovieData({
      id: 27205, title: 'Inception', overview: 'Dreams', poster_path: '/p.jpg', backdrop_path: '',
      release_date: '2010-07-15', runtime: 148, genres: [{ id: 28, name: 'Action' }], vote_average: 8.4, vote_count: 38000,
    });
    expect(data).toMatchObject({ tmdbId: 27205, title: 'Inception', backdropPath: null, runtime: 148, genres: ['Action'], tmdbRating: 8.4 });
    expect(data.releaseDate.toISOString().slice(0, 10)).toBe('2010-07-15');
  });

  it('maps list results using the genre map, and handles a missing date', () => {
    const genreMap = new Map([[28, 'Action'], [878, 'Science Fiction']]);
    const data = toMovieData({ id: 1, title: 'X', release_date: '', genre_ids: [28, 878, 999] }, genreMap);
    expect(data.genres).toEqual(['Action', 'Science Fiction']);
    expect(data.releaseDate).toBeNull();
    expect(data.runtime).toBeNull();
  });
});

describe('parseMovieId', () => {
  it('understands our UUIDs and TMDB ids', () => {
    expect(parseMovieId('550')).toEqual({ tmdbId: 550 });
    expect(parseMovieId('3f2b8c1e-1234-4abc-9def-0123456789ab')).toEqual({ id: '3f2b8c1e-1234-4abc-9def-0123456789ab' });
  });

  it('rejects anything else', () => {
    for (const bad of ['abc', '0', '-5', '1.5', '99999999999', '']) {
      expect(parseMovieId(bad)).toBeNull();
    }
  });
});

describe('createCache', () => {
  it('remembers values until they expire', async () => {
    vi.useFakeTimers();
    const cache = createCache({ ttlMs: 1000 });
    const fn = vi.fn(async () => 'value');

    await cache.wrap('k', fn);
    await cache.wrap('k', fn);
    expect(fn).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1001);
    await cache.wrap('k', fn);
    expect(fn).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('drops the oldest entry when full', () => {
    const cache = createCache({ ttlMs: 60_000, maxEntries: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBe(3);
  });

  it('does not cache errors', async () => {
    const cache = createCache({ ttlMs: 60_000 });
    await expect(cache.wrap('k', async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(await cache.wrap('k', async () => 'ok')).toBe('ok');
  });
});
