// App-wide behaviour: security headers, CORS, docs, errors
import { describe, expect, it } from 'vitest';
import { api } from '../helpers.js';

describe('app', () => {
  it('health check', async () => {
    const res = await api().get('/');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('sends security headers and hides Express', async () => {
    const res = await api().get('/');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('allows a local frontend (CORS) with cookies', async () => {
    const res = await api().get('/').set('Origin', 'http://localhost:3000');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('does not allow other websites', async () => {
    const res = await api().get('/').set('Origin', 'https://evil.example.com');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers CORS preflight requests', async () => {
    const res = await api()
      .options('/movies/1/comments')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('serves the API docs', async () => {
    const spec = await api().get('/docs/openapi.json');
    expect(spec.status).toBe(200);
    expect(spec.body.openapi).toMatch(/^3\./);
    expect(Object.keys(spec.body.paths)).toContain('/movies/{id}/comments');

    const page = await api().get('/docs/');
    expect(page.status).toBe(200);
    expect(page.text).toContain('swagger-ui');
  });

  it('404 for unknown routes', async () => {
    const res = await api().get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.message).toMatch(/Not found/);
  });

  it('400 for broken JSON', async () => {
    const res = await api().post('/auth/login').set('Content-Type', 'application/json').send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Invalid JSON body');
  });

  it('413 for huge bodies', async () => {
    const res = await api().post('/auth/login').send({ email: 'a@b.co', password: 'x'.repeat(20_000) });
    expect(res.status).toBe(413);
  });

  it('CSRF guard: blocks data-changing requests from other websites', async () => {
    const body = { email: 'nobody@example.com', password: 'whatever123' };
    const evil = await api().post('/auth/login').set('Origin', 'https://evil.example').send(body);
    expect(evil.status).toBe(403);

    // Allowed origins (localhost outside production), no Origin (curl/Postman), and reads all pass
    const local = await api().post('/auth/login').set('Origin', 'http://localhost:3000').send(body);
    expect(local.status).toBe(401);
    expect((await api().post('/auth/login').send(body)).status).toBe(401);
    expect((await api().get('/').set('Origin', 'https://evil.example')).status).toBe(200);
  });
});
