// Watched / 👍👎 / watchlist, and the movie page stats
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, cleanup, createMovie, createUser } from '../helpers.js';

let user;
let movie;
const setMe = (body, who = user) => api().put(`/movies/${movie.id}/me`).set(who.auth).send(body);

beforeAll(async () => {
  user = await createUser();
  movie = await createMovie({ title: 'Vitest: My movies' });
});
afterAll(cleanup);

describe('my movies', () => {
  it('needs a verified login', async () => {
    expect((await api().put(`/movies/${movie.id}/me`).send({ watched: true })).status).toBe(401);
    const unverified = await createUser({ verified: false });
    const res = await setMe({ watched: true }, unverified);
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/verify/i);
  });

  it('watchlist, then watching removes it from the watchlist', async () => {
    let res = await setMe({ inWatchlist: true });
    expect(res.body.me).toEqual({ watched: false, recommend: null, inWatchlist: true });
    expect(res.body.stats.inWatchlists).toBe(1);

    res = await setMe({ watched: true });
    expect(res.body.me).toEqual({ watched: true, recommend: null, inWatchlist: false });
  });

  it('👍 marks as watched; un-watching removes the 👍', async () => {
    await setMe({ watched: false });
    let res = await setMe({ recommend: 'UP' });
    expect(res.body.me).toMatchObject({ watched: true, recommend: 'UP' });
    expect(res.body.stats).toMatchObject({ watched: 1, thumbsUp: 1 });

    res = await setMe({ watched: false });
    expect(res.body.me).toMatchObject({ watched: false, recommend: null });
    expect(res.body.stats.thumbsUp).toBe(0);
  });

  it('rejects contradictions and junk', async () => {
    expect((await setMe({ watched: false, recommend: 'UP' })).status).toBe(400);
    expect((await setMe({})).status).toBe(400);
    expect((await setMe({ recommend: 'MAYBE' })).status).toBe(400);
    expect((await api().put('/movies/not-an-id/me').set(user.auth).send({ watched: true })).status).toBe(404);
  });

  it('movie page shows stats to everyone and "me" when logged in', async () => {
    await setMe({ recommend: 'DOWN' });

    const guest = await api().get(`/movies/${movie.tmdbId}`); // TMDB id works too
    expect(guest.status).toBe(200);
    expect(guest.body.movie.stats).toMatchObject({ watched: 1, thumbsDown: 1 });
    expect(guest.body.movie.me).toBeUndefined();

    const mine = await api().get(`/movies/${movie.id}`).set(user.auth);
    expect(mine.body.movie.me).toEqual({ watched: true, recommend: 'DOWN', inWatchlist: false });
  });

  it('lists my watched movies and watchlist', async () => {
    const other = await createMovie({ title: 'Vitest: Watchlist' });
    await api().put(`/movies/${other.id}/me`).set(user.auth).send({ inWatchlist: true });

    const watchlist = await api().get('/me/watchlist').set(user.auth);
    expect(watchlist.body.movies.map((m) => m.title)).toEqual(['Vitest: Watchlist']);
    expect(watchlist.body.movies[0].me.inWatchlist).toBe(true);

    const watched = await api().get('/me/watched').set(user.auth);
    expect(watched.body.movies.map((m) => m.title)).toEqual(['Vitest: My movies']);
    expect(watched.body.pagination.total).toBe(1);
  });

  it('removing everything deletes the row (counts back to 0)', async () => {
    const res = await setMe({ watched: false, inWatchlist: false });
    expect(res.body.me).toEqual({ watched: false, recommend: null, inWatchlist: false });
    expect(res.body.stats).toMatchObject({ watched: 0, thumbsUp: 0, thumbsDown: 0 });
  });
});
