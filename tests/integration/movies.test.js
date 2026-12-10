// Movie routes that call TMDB. TMDB is replaced by a fake, so these run offline and
// never depend on TMDB's data changing.
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/tmdb.js', async (importOriginal) => {
  const real = await importOriginal();
  const fakeMovie = (id, title) => ({ id, title, overview: 'Fake', release_date: '2020-01-01', genre_ids: [18], vote_average: 7, vote_count: 100 });
  return {
    ...real,
    getGenreMap: async () => new Map([[18, 'Drama'], [28, 'Action']]),
    searchTmdbMovies: vi.fn(async ({ query }) => ({
      page: 1, total_pages: 1, total_results: 1, results: [fakeMovie(2_100_000_001, `Vitest search: ${query}`)],
    })),
    discoverTmdbMovies: vi.fn(async () => ({
      page: 1, total_pages: 900, total_results: 18000, results: [fakeMovie(2_100_000_002, 'Vitest discover')],
    })),
    fetchCredits: vi.fn(async () => ({
      cast: [{ name: 'Second', character: 'B', order: 1 }, { name: 'First', character: 'A', order: 0, profile_path: '/a.jpg' }],
    })),
    fetchWatchProviders: vi.fn(async () => ({
      results: { US: { link: 'https://jw.example/us', flatrate: [{ provider_name: 'Netflix', logo_path: '/n.png', display_priority: 1 }] } },
    })),
  };
});

const { api, cleanup } = await import('../helpers.js');
const tmdb = await import('../../src/services/tmdb.js');

afterAll(cleanup);

describe('movies (fake TMDB)', () => {
  it('search saves results and returns them', async () => {
    const res = await api().get('/movies?search=dream');
    expect(res.status).toBe(200);
    expect(res.body.movies[0]).toMatchObject({ title: 'Vitest search: dream', genres: ['Drama'], releaseDate: '2020-01-01' });
    expect(res.body.movies[0].id).toMatch(/^[0-9a-f-]{36}$/); // saved in our database
  });

  it('browse caps pages at 500 and rejects unknown genres', async () => {
    const res = await api().get('/movies?genre=Drama&sort=rating');
    expect(res.body.pagination.totalPages).toBe(500);
    expect(tmdb.discoverTmdbMovies).toHaveBeenCalledWith(expect.objectContaining({ genreId: 18, sort: 'rating' }));

    const bad = await api().get('/movies?genre=Cartoons');
    expect(bad.status).toBe(400);
  });

  it('cast is sorted by billing order', async () => {
    const res = await api().get('/movies/2100000001/cast');
    expect(res.body.cast.map((p) => p.name)).toEqual(['First', 'Second']);
  });

  it('where to watch: per country, with other countries listed', async () => {
    const us = await api().get('/movies/2100000001/where-to-watch?country=us');
    expect(us.body).toMatchObject({ country: 'US', available: true, stream: [{ name: 'Netflix', logoPath: '/n.png' }], source: 'JustWatch' });

    const ng = await api().get('/movies/2100000001/where-to-watch?country=NG');
    expect(ng.body).toMatchObject({ available: false, stream: [], availableIn: ['US'] });

    expect((await api().get('/movies/2100000001/where-to-watch?country=Nigeria')).status).toBe(400);
  });
});
