const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtemp, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

test('game chat requires login and forwards only room chat using the server-held Volt token', async () => {
  const originalFetch = global.fetch;
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'solarian-chat-test-'));
  process.env.SOLARIAN_GAME_SETTINGS_PATH = path.join(temporary, 'settings.json');
  process.env.DISCORD_CLIENT_ID = 'test-discord-app';
  process.env.DISCORD_CLIENT_SECRET = 'test-discord-secret';
  process.env.ALLOWED_ROLES = '';
  let admin = false;
  const requests = [];
  global.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    if (String(url).endsWith('/api/login')) {
      return { ok: true, json: async () => ({ userId: '123456789012345', username: 'Explorer', token: 'private-volt-token' }) };
    }
    if (String(url).endsWith('/oauth2/token')) {
      return { ok: true, json: async () => ({ access_token: 'private-discord-token' }) };
    }
    if (String(url).endsWith('/users/@me')) {
      return { ok: true, json: async () => ({ id: '123456789012345', username: 'Discord Explorer' }) };
    }
    if (String(url).endsWith('/auth/expedition/discord')) {
      assert.equal(options.headers.Authorization, 'Bearer private-discord-token');
      return { ok: true, json: async () => ({ userId: '123456789012345', username: 'Explorer', token: 'discord-linked-volt-token' }) };
    }
    if (String(url).endsWith('/api/admin/check')) return { status: 200, json: async () => ({ isAdmin: admin }) };
    return { status: 200, json: async () => [{ id: 0, name: 'Robo Lounge' }, { id: 12, name: 'Explorers' }] };
  };
  const { app } = require('../src/web/server');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  // Use the real fetch for the local app, with only its upstream mocked.
  const call = (path, options) => originalFetch(`${base}${path}`, options);
  try {
    let response = await call('/api/account/chat/rooms');
    assert.equal(response.status, 401);
    assert.equal(requests.length, 0);
    response = await call('/auth/volt', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Explorer', password: 'test-password' }),
    });
    assert.equal(response.status, 204);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    assert.ok(!cookie.includes('private-volt-token'));
    response = await call('/api/account/chat/rooms', { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [{ id: 0, name: 'Robo Lounge' }, { id: 12, name: 'Explorers' }]);
    assert.equal(requests.at(-1).options.headers.Authorization, 'Bearer private-volt-token');
    response = await call('/api/account/chat/messages?room=12', {
      method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Hello from the hangar', username: 'Spoofed' }),
    });
    assert.equal(response.status, 200);
    assert.ok(requests.at(-1).url.includes('/api/chat/messages?room=12'));
    assert.deepEqual(JSON.parse(requests.at(-1).options.body), { message: 'Hello from the hangar' });
    response = await call('/api/account/chat/messages?room=bad', { headers: { Cookie: cookie } });
    assert.equal(response.status, 400);
    response = await call('/api/account/chat/direct', { headers: { Cookie: cookie } });
    assert.equal(response.status, 404);
    const dmPath = '/api/account/direct/123456789012346';
    response = await call(dmPath);
    assert.equal(response.status, 401);
    response = await call(dmPath, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    assert.ok(requests.at(-1).url.endsWith('/api/chat/direct/123456789012346'));
    assert.equal(requests.at(-1).options.headers.Authorization, 'Bearer private-volt-token');
    response = await call(dmPath, {
      method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Private transmission', sender: 'Spoofed' }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(requests.at(-1).options.body), { message: 'Private transmission' });
    response = await call(dmPath, { method: 'DELETE', headers: { Cookie: cookie } });
    assert.equal(response.status, 405);
    const settingsRequest = {
      method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ defaultRoom: 12, hiddenRooms: [0] }),
    };
    response = await call('/api/account/admin/chat', settingsRequest);
    assert.equal(response.status, 403, 'non-admins cannot save directives');
    admin = true;
    response = await call('/api/account/admin/chat', settingsRequest);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { defaultRoom: 12, hiddenRooms: [0] });
    response = await call('/api/account/chat/rooms', { headers: { Cookie: cookie } });
    assert.deepEqual(await response.json(), [{ id: 12, name: 'Explorers' }]);
    response = await call('/api/account/chat/settings', { headers: { Cookie: cookie } });
    assert.deepEqual(await response.json(), { defaultRoom: 12 });
    for (const method of ['GET', 'POST']) {
      response = await call('/api/account/chat/messages?room=0', {
        method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        ...(method === 'POST' ? { body: JSON.stringify({ message: 'blocked' }) } : {}),
      });
      assert.equal(response.status, 403, 'hidden channels cannot be read or posted to');
    }
    response = await call('/api/account/admin/chat', {
      ...settingsRequest, body: JSON.stringify({ defaultRoom: 12, hiddenRooms: [12] }),
    });
    assert.equal(response.status, 400, 'default channel must remain visible');
    const { createGameSettings } = require('../src/web/game-settings');
    assert.deepEqual(await createGameSettings(process.env.SOLARIAN_GAME_SETTINGS_PATH).read(),
      { defaultRoom: 12, hiddenRooms: [0] }, 'settings persist outside the process store');
    admin = false;
    response = await call('/api/account/admin/chat', { headers: { Cookie: cookie } });
    assert.equal(response.status, 403, 'revoked admin access is checked again');

    response = await call('/auth/discord', { redirect: 'manual' });
    const state = new URL(response.headers.get('location')).searchParams.get('state');
    const stateCookie = response.headers.get('set-cookie').split(';')[0];
    response = await call(`/auth/discord/callback?state=${state}&code=test-code`, {
      redirect: 'manual', headers: { Cookie: stateCookie },
    });
    assert.equal(response.status, 302);
    const discordSession = response.headers.getSetCookie().find((entry) => entry.startsWith('solarian_session='));
    assert.ok(discordSession);
    admin = true;
    response = await call('/api/account/admin/check', { headers: { Cookie: discordSession.split(';')[0] } });
    assert.deepEqual(await response.json(), { isAdmin: true });
    assert.equal(requests.at(-1).options.headers.Authorization, 'Bearer discord-linked-volt-token');
  } finally {
    global.fetch = originalFetch;
    await new Promise((resolve) => server.close(resolve));
    await rm(temporary, { recursive: true, force: true });
  }
});
