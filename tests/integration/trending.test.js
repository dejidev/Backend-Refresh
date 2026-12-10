// "Trending here" and "most recommended" from our users' activity
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, cleanup, createMovie, createUser } from '../helpers.js';

let loved, discussed;

beforeAll(async () => {
  const users = await Promise.all([1, 2, 3].map((i) => createUser({ name: `Fan${i}` })));
  [loved, discussed] = await Promise.all([createMovie({ title: 'Vitest: Loved' }), createMovie({ title: 'Vitest: Discussed' })]);

  // loved: 3 × 👍 (each also counts as watched) = 3×3 + 3×2 = 15
  await Promise.all(users.map((u) => api().put(`/movies/${loved.id}/me`).set(u.auth).send({ recommend: 'UP' })));
  // discussed: 2 comments = 2×2 = 4, plus one 👎 (+1 and watched +2) = 7
  await api().post(`/movies/${discussed.id}/comments`).set(users[0].auth).send({ text: 'Hmm' });
  await api().post(`/movies/${discussed.id}/comments`).set(users[1].auth).send({ text: 'Agreed' });
  await api().put(`/movies/${discussed.id}/me`).set(users[2].auth).send({ recommend: 'DOWN' });
});
afterAll(cleanup);

describe('trending here', () => {
  it('scores recent activity', async () => {
    const res = await api().get('/trending/here?days=1&limit=50');
    expect(res.status).toBe(200);
    const byTitle = Object.fromEntries(res.body.movies.map((m) => [m.title, m.trending]));

    expect(byTitle['Vitest: Loved']).toEqual({ score: 15, watched: 3, thumbsUp: 3, thumbsDown: 0, watchlisted: 0, comments: 0 });
    expect(byTitle['Vitest: Discussed']).toEqual({ score: 7, watched: 1, thumbsUp: 0, thumbsDown: 1, watchlisted: 0, comments: 2 });

    const titles = res.body.movies.map((m) => m.title);
    expect(titles.indexOf('Vitest: Loved')).toBeLessThan(titles.indexOf('Vitest: Discussed'));
  });

  it('validates its query', async () => {
    expect((await api().get('/trending/here?days=31')).status).toBe(400);
    expect((await api().get('/trending/worldwide?window=month')).status).toBe(400);
  });
});

describe('most recommended', () => {
  it('needs enough votes, and shows the breakdown', async () => {
    const res = await api().get('/movies/most-recommended?minVotes=3&limit=50');
    const lovedRow = res.body.movies.find((m) => m.title === 'Vitest: Loved');
    expect(lovedRow.recommendation).toEqual({ thumbsUp: 3, thumbsDown: 0, percent: 100 });
    expect(res.body.movies.some((m) => m.title === 'Vitest: Discussed')).toBe(false); // only 1 vote
  });
});
