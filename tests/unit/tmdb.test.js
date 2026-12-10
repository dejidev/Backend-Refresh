// The TMDB helper, with fetch replaced by a fake so no real request is made
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tmdbRequest } from '../../src/services/tmdb.js';

const reply = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

describe('tmdbRequest', () => {
  beforeEach(() => {
    process.env.TMDB_READ_TOKEN ||= 'test-token';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the token and query params', async () => {
    const fetchMock = vi.fn(async () => reply(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await tmdbRequest('/movie/popular', { page: 2, year: undefined })).toEqual({ ok: true });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url.toString()).toBe('https://api.themoviedb.org/3/movie/popular?page=2');
    expect(options.headers.Authorization).toMatch(/^Bearer /);
  });

  it('keeps 404 as 404 and turns other failures into 502', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(404, { status_message: 'Not found' })));
    await expect(tmdbRequest('/movie/1')).rejects.toMatchObject({ status: 404 });

    vi.stubGlobal('fetch', vi.fn(async () => reply(500, {})));
    await expect(tmdbRequest('/movie/1')).rejects.toMatchObject({ status: 502 });

    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNRESET'); }));
    await expect(tmdbRequest('/movie/1')).rejects.toMatchObject({ status: 502 });
  });

  it('waits and retries when TMDB says "too many requests"', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply(429, {}, { 'Retry-After': '1' }))
      .mockResolvedValueOnce(reply(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await tmdbRequest('/movie/popular')).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up after 2 retries', async () => {
    const fetchMock = vi.fn(async () => reply(429, {}, { 'Retry-After': '1' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(tmdbRequest('/movie/popular')).rejects.toMatchObject({ status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  }, 10_000);
});
