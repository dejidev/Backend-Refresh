// Roles: only admins manage users
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, cleanup, createUser } from '../helpers.js';

let admin;
let user;

beforeAll(async () => {
  admin = await createUser({ name: 'Admin', role: 'ADMIN' });
  user = await createUser({ name: 'Normal' });
});
afterAll(cleanup);

describe('admin', () => {
  it('normal users get 403, guests 401', async () => {
    expect((await api().get('/users').set(user.auth)).status).toBe(403);
    expect((await api().get('/users')).status).toBe(401);
  });

  it('lists and filters users', async () => {
    const res = await api().get('/users?role=ADMIN&limit=100').set(admin.auth);
    expect(res.status).toBe(200);
    expect(res.body.users.every((u) => u.role === 'ADMIN')).toBe(true);
    expect(res.body.users.some((u) => u.id === admin.id)).toBe(true);
    expect(res.body.users[0].password).toBeUndefined();
  });

  it('changes roles, and the change applies straight away', async () => {
    const res = await api().patch(`/users/${user.id}/role`).set(admin.auth).send({ role: 'ADMIN' });
    expect(res.body.user.role).toBe('ADMIN');
    expect((await api().get('/users').set(user.auth)).status).toBe(200); // same token, new role

    await api().patch(`/users/${user.id}/role`).set(admin.auth).send({ role: 'USER' });
    expect((await api().get('/users').set(user.auth)).status).toBe(403);
  });

  it('refuses bad roles, and changing or deleting yourself', async () => {
    expect((await api().patch(`/users/${user.id}/role`).set(admin.auth).send({ role: 'GOD' })).status).toBe(400);
    expect((await api().patch(`/users/${admin.id}/role`).set(admin.auth).send({ role: 'USER' })).status).toBe(400);
    expect((await api().delete(`/users/${admin.id}`).set(admin.auth)).status).toBe(400);
  });

  it('deletes a user', async () => {
    const victim = await createUser({ name: 'Victim' });
    expect((await api().delete(`/users/${victim.id}`).set(admin.auth)).status).toBe(200);
    expect((await api().get(`/users/${victim.id}`).set(admin.auth)).status).toBe(404);
    expect((await api().get('/auth/me').set(victim.auth)).status).toBe(401);
  });
});
