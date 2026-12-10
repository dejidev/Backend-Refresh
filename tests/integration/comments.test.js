// Discussion: comments, replies, likes, editing, deleting, moderation
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, cleanup, createMovie, createUser } from '../helpers.js';

let ada, bo, admin, unverified, movie, otherMovie;
const post = (who, body, target = movie) => api().post(`/movies/${target.id}/comments`).set(who.auth).send(body);

beforeAll(async () => {
  [ada, bo, admin, unverified] = await Promise.all([
    createUser({ name: 'Ada' }),
    createUser({ name: 'Bo' }),
    createUser({ name: 'Admin', role: 'ADMIN' }),
    createUser({ name: 'Cy', verified: false }),
  ]);
  [movie, otherMovie] = await Promise.all([createMovie({ title: 'Vitest: Comments' }), createMovie()]);
});
afterAll(cleanup);

describe('posting', () => {
  it('guests 401, unverified 403, bad text 400', async () => {
    expect((await api().post(`/movies/${movie.id}/comments`).send({ text: 'hi' })).status).toBe(401);
    expect((await post(unverified, { text: 'hi' })).status).toBe(403);
    expect((await post(ada, { text: '  ' })).status).toBe(400);
  });

  it('creates a comment', async () => {
    const res = await post(ada, { text: ' Great film ', isSpoiler: true });
    expect(res.status).toBe(201);
    expect(res.body.comment).toMatchObject({
      text: 'Great film', isSpoiler: true, parentId: null, deleted: false, likes: 0, replyCount: 0, edited: false,
      author: { id: ada.id, name: 'Ada' },
    });
  });
});

describe('a thread', () => {
  let top, reply;

  beforeAll(async () => {
    top = (await post(ada, { text: 'Top comment' })).body.comment;
    reply = (await post(bo, { text: 'A reply', parentId: top.id })).body.comment;
  });

  it('replies attach to the thread, even replies to replies', async () => {
    expect(reply.parentId).toBe(top.id);
    const nested = (await post(ada, { text: 'Reply to reply', parentId: reply.id })).body.comment;
    expect(nested.parentId).toBe(top.id);

    const replies = await api().get(`/comments/${top.id}/replies`);
    expect(replies.body.comments.map((c) => c.text)).toEqual(['A reply', 'Reply to reply']);
  });

  it('cannot reply across movies', async () => {
    expect((await post(ada, { text: 'x', parentId: top.id }, otherMovie)).status).toBe(404);
  });

  it('likes: once per user, likedByMe per viewer', async () => {
    expect((await api().post(`/comments/${top.id}/like`).set(bo.auth)).body).toEqual({ likes: 1, likedByMe: true });
    expect((await api().post(`/comments/${top.id}/like`).set(bo.auth)).body.likes).toBe(1);
    expect((await api().post(`/comments/${top.id}/like`).set(unverified.auth)).status).toBe(403);

    expect((await api().get(`/comments/${top.id}`).set(bo.auth)).body.comment.likedByMe).toBe(true);
    expect((await api().get(`/comments/${top.id}`).set(ada.auth)).body.comment.likedByMe).toBe(false);
    expect((await api().get(`/comments/${top.id}`)).body.comment.likedByMe).toBe(false);
  });

  it('lists top-level comments, newest or most liked', async () => {
    const newest = await api().get(`/movies/${movie.id}/comments`);
    expect(newest.body.comments.every((c) => c.parentId === null)).toBe(true);
    expect(newest.body.comments[0].text).toBe('Top comment');

    const top3 = await api().get(`/movies/${movie.tmdbId}/comments?sort=top`);
    expect(top3.body.comments[0]).toMatchObject({ text: 'Top comment', likes: 1, replyCount: 2 });
    expect((await api().get(`/movies/${movie.id}/comments?sort=best`)).status).toBe(400);
  });

  it('only the author edits; a text change shows "edited"', async () => {
    expect((await api().patch(`/comments/${top.id}`).set(bo.auth).send({ text: 'hacked' })).status).toBe(403);
    expect((await api().patch(`/comments/${top.id}`).set(admin.auth).send({ text: 'hacked' })).status).toBe(403);

    const flagOnly = await api().patch(`/comments/${top.id}`).set(ada.auth).send({ isSpoiler: true });
    expect(flagOnly.body.comment.edited).toBe(false);
    const res = await api().patch(`/comments/${top.id}`).set(ada.auth).send({ text: 'Top comment (fixed)' });
    expect(res.body.comment).toMatchObject({ text: 'Top comment (fixed)', edited: true });
  });

  it('movie stats count comments', async () => {
    const res = await api().get(`/movies/${movie.id}`);
    expect(res.body.movie.stats.comments).toBe(4); // "Great film" + top + 2 replies
  });

  it('deleting a comment with replies keeps it as [deleted]; the last reply removes it', async () => {
    expect((await api().delete(`/comments/${top.id}`).set(bo.auth)).status).toBe(403);
    expect((await api().delete(`/comments/${top.id}`).set(ada.auth)).status).toBe(200);

    const kept = (await api().get(`/comments/${top.id}`)).body.comment;
    expect(kept).toMatchObject({ deleted: true, text: null, author: null, likes: 0, replyCount: 2 });
    expect((await api().post(`/comments/${top.id}/like`).set(bo.auth)).status).toBe(404);
    expect((await post(bo, { text: 'x', parentId: reply.id })).status).toBe(400);

    const replies = (await api().get(`/comments/${top.id}/replies`)).body.comments;
    expect((await api().delete(`/comments/${replies[0].id}`).set(admin.auth)).status).toBe(200); // moderation
    expect((await api().delete(`/comments/${replies[1].id}`).set(ada.auth)).status).toBe(200);
    expect((await api().get(`/comments/${top.id}`)).status).toBe(404);
  });

  it('404 for unknown comments and movies', async () => {
    expect((await api().get('/comments/00000000-0000-0000-0000-000000000000')).status).toBe(404);
    expect((await api().get('/movies/abc/comments')).status).toBe(404);
  });
});
