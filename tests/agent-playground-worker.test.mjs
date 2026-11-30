import assert from 'node:assert/strict';
import test from 'node:test';
import { createHandler } from '../worker/index.js';

const origin = 'https://dock.example';
const owner = 'owner@example.com';
const secret = 'runtime-only-secret-at-least-32-characters';
const env = { OWNER_EMAIL: owner, AGENT_SERVER_URL: 'https://runtime.example/', AGENT_SERVER_SECRET: secret };
const access = email => ({ access: { getIdentity: async () => ({ email }) } });
const request = (path, options) => new Request(origin + path, options);

test('agent runtime stays behind owner access and rejects cross-origin writes', async () => {
  let calls = 0;
  const handler = createHandler({ networkFetch: async () => { calls++; } });
  assert.equal((await handler(request('/_agent/status'), env, access('guest@example.com'))).status, 403);
  assert.equal((await handler(request('/_agent/models'), env, access('guest@example.com'))).status, 403);
  assert.equal((await handler(request('/_agent/status', {
    headers: { Cookie: '__Host-dock_preview_jane=1' },
  }), env, access(owner))).status, 403);
  assert.equal((await handler(request('/_agent/start', {
    method: 'POST', headers: { Origin: 'https://other.example', 'Content-Type': 'application/json' }, body: '{}',
  }), env, access(owner))).status, 403);
  assert.equal(calls, 0);
});

test('model readiness stays distinct from runtime authentication failures', async () => {
  let status = 200;
  const handler = createHandler({ networkFetch: async upstream => {
    assert.equal(upstream.url, 'https://runtime.example/_agent/models');
    assert.equal(upstream.headers.get('Authorization'), 'Bearer ' + secret);
    return Response.json({ ollama: { status: 'offline' } }, { status });
  } });
  const result = await handler(request('/_agent/models'), env, access(owner));
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { ollama: { status: 'offline' } });
  status = 403;
  const rejected = await handler(request('/_agent/models'), env, access(owner));
  assert.equal(rejected.status, 502);
  assert.match((await rejected.json()).error, /DOCK_ORIGIN/);
});

test('agent gateway forwards bounded JSON and only its dedicated upstream credentials', async () => {
  const handler = createHandler({ networkFetch: async upstream => {
    assert.equal(upstream.url, 'https://runtime.example/_agent/prompt');
    assert.equal(upstream.redirect, 'error');
    assert.equal(upstream.headers.get('Authorization'), 'Bearer ' + secret);
    assert.equal(upstream.headers.get('Origin'), origin);
    assert.equal(upstream.headers.has('Cookie'), false);
    assert.deepEqual(await upstream.json(), { prompt: 'Hello' });
    return Response.json({ running: true }, { headers: { 'Set-Cookie': 'unexpected=1' } });
  } });
  const result = await handler(request('/_agent/prompt', {
    method: 'POST', headers: { Origin: origin, Cookie: 'session=1', 'Content-Type': 'application/json' },
    body: '{"prompt":"Hello"}',
  }), env, access(owner));
  assert.equal(result.status, 200);
  assert.equal(result.headers.has('Set-Cookie'), false);
  assert.deepEqual(await result.json(), { running: true });
});

test('agent gateway accepts JPEG frames and rejects unrelated upstream content', async () => {
  const frame = Uint8Array.of(255, 216, 255, 217);
  const handler = createHandler({ networkFetch: async () => new Response(frame, {
    headers: { 'Content-Type': 'image/jpeg' },
  }) });
  const result = await handler(request('/_agent/frame'), env, access(owner));
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), frame);
  assert.equal((await handler(request('/_agent/status'), env, access(owner))).status, 502);
  assert.equal((await handler(request('/_agent/status'), { OWNER_EMAIL: owner }, access(owner))).status, 503);
});
