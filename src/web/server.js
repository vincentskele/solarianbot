const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
const { createCatalog } = require('./catalog');
const { createGameSettings } = require('./game-settings');
const { createExpedition, TRACKS, ROLES } = require('./expedition');
const { getTitle, normalizeTitle } = require('../lib/solarian-titles');

const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function readVoltConfig() {
  const filename = process.env.VOLT_ENV_PATH || path.resolve(__dirname, '../../../volt1/.env');
  try {
    return dotenv.parse(readFileSync(filename));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {};
  }
}

const volt = readVoltConfig();
const host = process.env.SOLARIAN_WEB_HOST || '127.0.0.1';
const port = Number(process.env.SOLARIAN_WEB_PORT) || 3001;
const sharedOrigin = process.env.SOLARIAN_SHARED_VOLT_ORIGIN
  ? new URL(process.env.SOLARIAN_SHARED_VOLT_ORIGIN).origin
  : null;
const sitePath = sharedOrigin ? '/expeditions' : '';
const home = `${sitePath}/`;
const redirectUri = process.env.SOLARIAN_DISCORD_REDIRECT_URI ||
  `${sharedOrigin || `http://127.0.0.1:${port}`}${sitePath}/auth/discord/callback`;
const localSecret = process.env.DISCORD_CLIENT_SECRET || process.env.CLIENT_SECRET;
const clientId = process.env.DISCORD_CLIENT_ID || (localSecret && process.env.CLIENT_ID) ||
  volt.DISCORD_CLIENT_ID || volt.CLIENT_ID;
const voltClientId = volt.DISCORD_CLIENT_ID || volt.CLIENT_ID;
const clientSecret = localSecret || (clientId === voltClientId && (volt.DISCORD_CLIENT_SECRET || volt.CLIENT_SECRET));
const guildId = process.env.SOLARIAN_LOGIN_GUILD_ID || volt.GUILD_ID || process.env.GUILD_ID;
const allowedRoles = (process.env.ALLOWED_ROLES ?? volt.ALLOWED_ROLES ?? '').split(',').map((role) => role.trim()).filter(Boolean);
const voltApiUrl = process.env.VOLT_API_URL || `http://127.0.0.1:${volt.SERVER_PORT || 3003}`;
const voltDbPath = process.env.VOLT_DB_PATH || path.resolve(__dirname, '../../../volt1/points.db');
const holdersPath = process.env.ROBO_CHECK_HOLDERS_PATH || volt.ROBO_CHECK_HOLDERS_PATH ||
  path.resolve(__dirname, '../../../robo-check/src/data/holders.json');
const imageDirectory = path.resolve(__dirname, '../data/img');
const catalog = createCatalog(require('../data/merged_mints.json'), imageDirectory);
const publicDirectory = path.join(__dirname, 'public');
const sessionLifetime = 24 * 60 * 60 * 1000;
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: redirectUri.startsWith('https:'), path: home };
const sessions = new Map();
const gameSettings = createGameSettings(process.env.SOLARIAN_GAME_SETTINGS_PATH ||
  path.resolve(__dirname, '../../.local/game-settings.json'));
const expeditionGoal = Number(process.env.SOLARIAN_EXPEDITION_GOAL);
const expedition = createExpedition(process.env.SOLARIAN_EXPEDITION_PATH ||
  path.resolve(__dirname, '../../.local/expedition.json'), {
  goal: Number.isSafeInteger(expeditionGoal) && expeditionGoal >= 4 && expeditionGoal <= 1_000_000
    ? expeditionGoal : undefined,
});
const titleNames = new Map(Object.keys(ROLES).map((title) => [normalizeTitle(title), title]));
const discordApi = 'https://discord.com/api/v10';

const app = express();
const site = express.Router();
app.disable('x-powered-by');
if (sharedOrigin) app.get(/^\/expeditions$/, (_req, res) => res.redirect(home));
app.use(home, site);
site.use(express.static(publicDirectory));
site.use(['/auth', '/api/account'], (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function getCookie(req, name) {
  const prefix = `${name}=`;
  return req.headers.cookie?.split(';').map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))?.slice(prefix.length);
}

function pruneSessions() {
  for (const [key, session] of sessions) {
    if (session.expiresAt <= Date.now()) sessions.delete(key);
  }
}

function startSession(req, res, profile) {
  pruneSessions();
  sessions.delete(getCookie(req, 'solarian_session'));
  const sessionId = randomBytes(32).toString('hex');
  sessions.set(sessionId, { ...profile, expiresAt: Date.now() + sessionLifetime });
  res.cookie('solarian_session', sessionId, { ...cookieOptions, maxAge: sessionLifetime });
}

async function voltUsername(discordId) {
  const query = 'SELECT username FROM economy WHERE userID = ?';
  try {
    let DatabaseSync;
    try {
      ({ DatabaseSync } = require('node:sqlite'));
    } catch (error) {
      if (error.code !== 'ERR_UNKNOWN_BUILTIN_MODULE') throw error;
      // Older Node releases can use the driver installed by the Volt checkout.
      const driver = require(require.resolve('sqlite3', { paths: [path.dirname(voltDbPath)] }));
      return await new Promise((resolve, reject) => {
        const db = new driver.Database(voltDbPath, driver.OPEN_READONLY, (openError) => {
          if (openError) return reject(openError);
          db.get(query, [discordId], (queryError, row) => {
            db.close((closeError) => {
              if (queryError || closeError) return reject(queryError || closeError);
              return resolve(row?.username);
            });
          });
        });
      });
    }
    const db = new DatabaseSync(voltDbPath, { readOnly: true });
    try {
      return db.prepare(query).get(discordId)?.username;
    } finally {
      db.close();
    }
  } catch (error) {
    console.warn('Volt display name unavailable:', error.code || error.name);
    return null;
  }
}

async function discordRequest(route, options) {
  const response = await fetch(`${discordApi}${route}`, {
    ...options,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Discord responded with HTTP ${response.status}`);
  return response.json();
}

async function connectDiscordToVolt(userId, accessToken) {
  try {
    const response = await fetch(new URL('/auth/expedition/discord', voltApiUrl), {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return null;
    const profile = await response.json();
    if (String(profile.userId) !== userId || typeof profile.token !== 'string' || !profile.token) return null;
    return profile;
  } catch {
    return null;
  }
}

site.get('/auth/discord', (_req, res) => {
  if (!clientId || !clientSecret || (allowedRoles.length && !guildId)) {
    return res.redirect(`${home}?login=unavailable`);
  }
  const state = randomBytes(32).toString('hex');
  res.cookie('solarian_oauth_state', state, { ...cookieOptions, maxAge: 10 * 60 * 1000 });
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: allowedRoles.length ? 'identify guilds.members.read' : 'identify',
    prompt: 'consent',
    state,
  });
  return res.redirect(`https://discord.com/oauth2/authorize?${params}`);
});

site.get('/auth/discord/callback', async (req, res) => {
  const state = getCookie(req, 'solarian_oauth_state');
  res.clearCookie('solarian_oauth_state', cookieOptions);
  if (!state || req.query.state !== state || typeof req.query.code !== 'string') {
    return res.redirect(`${home}?login=retry`);
  }
  if (!clientId || !clientSecret) return res.redirect(`${home}?login=unavailable`);

  try {
    const token = await discordRequest('/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code: req.query.code,
      }),
    });
    const user = await discordRequest('/users/@me', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    if (!/^\d{15,25}$/.test(user.id)) throw new Error('Discord returned an invalid user ID');
    if (allowedRoles.length) {
      const member = await fetch(`${discordApi}/users/@me/guilds/${encodeURIComponent(guildId)}/member`, {
        headers: { Authorization: `Bearer ${token.access_token}` },
        signal: AbortSignal.timeout(10000),
      });
      if ([403, 404].includes(member.status)) return res.redirect(`${home}?login=denied`);
      if (!member.ok) throw new Error(`Discord membership check returned HTTP ${member.status}`);
      const { roles } = await member.json();
      if (!Array.isArray(roles) || !roles.some((role) => allowedRoles.includes(role))) {
        return res.redirect(`${home}?login=denied`);
      }
    }
    const profile = await connectDiscordToVolt(user.id, token.access_token);
    startSession(req, res, {
      id: user.id,
      name: profile?.username || await voltUsername(user.id) || user.username,
      voltToken: profile?.token,
    });
    return res.redirect(home);
  } catch (error) {
    console.error('Discord sign-in failed:', error.message);
    return res.redirect(`${home}?login=retry`);
  }
});

site.post('/auth/volt', express.json({ limit: '8kb' }), async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || !username.trim() || typeof password !== 'string' || !password) {
    return res.status(400).json({ message: 'Enter your Volt username and password.' });
  }
  try {
    const response = await fetch(new URL('/api/login', voltApiUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 401) return res.status(401).json({ message: 'Invalid Volt username or password.' });
    if (!response.ok) throw new Error(`Volt login returned HTTP ${response.status}`);
    const profile = await response.json();
    const id = String(profile.userId || '');
    if (!profile.token || !/^\d{15,25}$/.test(id)) throw new Error('Volt returned an invalid profile');
    startSession(req, res, { id, name: profile.username || username.trim(), voltToken: profile.token });
    return res.sendStatus(204);
  } catch (error) {
    console.error('Volt sign-in unavailable:', error.message);
    return res.status(502).json({ message: 'Volt sign-in is unavailable right now.' });
  }
});

site.post('/auth/logout', (req, res) => {
  sessions.delete(getCookie(req, 'solarian_session'));
  res.clearCookie('solarian_session', cookieOptions);
  res.sendStatus(204);
});

site.get('/api/account/config', (_req, res) => res.json({ sharedOrigin }));

function chatToken(req) {
  pruneSessions();
  const session = sessions.get(getCookie(req, 'solarian_session'));
  const bearer = sharedOrigin && /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(req.get('authorization') || '')?.[1];
  return session?.voltToken || (!session && bearer);
}

async function voltJson(token, route) {
  const response = await fetch(new URL(route, voltApiUrl), {
    headers: { Authorization: `Bearer ${token}` }, redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok && response.status !== 200) throw new Error('Volt is unavailable.');
  return response.json();
}

site.get('/api/account/admin/check', async (req, res) => {
  const token = chatToken(req);
  if (!token) return res.json({ isAdmin: false });
  try {
    const result = await voltJson(token, '/api/admin/check');
    res.json({ isAdmin: result.isAdmin === true });
  } catch { res.status(503).json({ message: 'Could not verify Volt admin access.' }); }
});

site.use('/api/account/admin/chat', async (req, res, next) => {
  const token = chatToken(req);
  if (!token) return res.status(401).json({ message: 'Volt sign-in required.' });
  try {
    const result = await voltJson(token, '/api/admin/check');
    if (result.isAdmin !== true) return res.status(403).json({ message: 'Admin access required.' });
    req.voltToken = token;
    next();
  } catch { res.status(503).json({ message: 'Could not verify Volt admin access.' }); }
});
site.get('/api/account/admin/chat', async (req, res) => {
  try {
    const rooms = await voltJson(req.voltToken, '/api/chat/rooms');
    res.json({ rooms, settings: await gameSettings.read() });
  } catch { res.status(503).json({ message: 'Could not load chat controls.' }); }
});
site.put('/api/account/admin/chat', express.json({ limit: '8kb' }), async (req, res) => {
  if (!req.is('application/json')) return res.sendStatus(415);
  const { defaultRoom, hiddenRooms } = req.body || {};
  if (!Number.isSafeInteger(defaultRoom) || defaultRoom < 0 || !Array.isArray(hiddenRooms) ||
      hiddenRooms.some((id) => !Number.isSafeInteger(id) || id < 0) || hiddenRooms.includes(defaultRoom)) {
    return res.status(400).json({ message: 'Choose a visible default channel and valid channel IDs.' });
  }
  try {
    const rooms = await voltJson(req.voltToken, '/api/chat/rooms');
    if (!rooms.some((room) => room.id === defaultRoom) ||
        hiddenRooms.some((id) => !rooms.some((room) => room.id === id))) {
      return res.status(400).json({ message: 'A selected channel no longer exists. Reload the controls.' });
    }
    const settings = await gameSettings.save({ defaultRoom, hiddenRooms: [...new Set(hiddenRooms)] });
    res.json(settings);
  } catch { res.status(503).json({ message: 'Could not save chat controls.' }); }
});
site.get('/api/account/chat/settings', async (req, res) => {
  if (!chatToken(req)) return res.status(401).json({ message: 'Volt sign-in required.' });
  try {
    const { defaultRoom } = await gameSettings.read();
    res.json({ defaultRoom });
  } catch { res.status(503).json({ message: 'Could not load chat settings.' }); }
});

// Forward only public room chat. Volt remains responsible for authentication,
// room access, message limits, and moderation.
site.all('/api/account/chat/:resource', express.json({ limit: '8kb' }), async (req, res) => {
  const { resource } = req.params;
  if (!['rooms', 'messages'].includes(resource) ||
      !(req.method === 'GET' || (resource === 'messages' && req.method === 'POST'))) {
    return res.sendStatus(404);
  }
  if (req.method === 'POST' && !req.is('application/json')) return res.sendStatus(415);
  const token = chatToken(req);
  if (!token) return res.status(401).json({ message: 'Sign in with Volt to connect to Comms.' });
  const url = new URL(`/api/chat/${resource}`, voltApiUrl);
  if (resource === 'messages') {
    const room = req.query.room ?? '0';
    if (typeof room !== 'string' || !/^\d{1,12}$/.test(room)) {
      return res.status(400).json({ message: 'Invalid chat room.' });
    }
    url.searchParams.set('room', room);
    url.searchParams.set('limit', '40');
  }
  try {
    const settings = await gameSettings.read();
    if (resource === 'messages' && settings.hiddenRooms.includes(Number(url.searchParams.get('room')))) {
      return res.status(403).json({ message: 'This channel is hidden in Expeditions.' });
    }
    const response = await fetch(url, {
      method: req.method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(req.method === 'POST' ? { body: JSON.stringify({ message: req.body?.message }) } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    const result = await response.json();
    res.status(response.status).json(resource === 'rooms' && response.status === 200 && Array.isArray(result)
      ? result.filter((room) => !settings.hiddenRooms.includes(room.id)) : result);
  } catch {
    res.status(502).json({ message: 'Comms signal lost. Try again shortly.' });
  }
});

async function loadVoltSession(authorization) {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(authorization || '')?.[1];
  if (!token || token.length > 4096) return null;
  let claims;
  try {
    claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const id = String(claims?.userId || '');
  if (!/^\d{15,25}$/.test(id)) return null;
  // The decoded ID selects a route. Volt verifies the token before we trust it.
  const response = await fetch(new URL(`/api/holder/${id}`, voltApiUrl), {
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if ([401, 403, 404].includes(response.status)) return null;
  if (!response.ok) throw new Error(`Volt profile returned HTTP ${response.status}`);
  const holder = await response.json();
  if (String(holder?.discordId) !== id) return null;
  return { profile: { id, name: holder.username || claims.username || 'Solarian' }, tokens: holder.tokens || [] };
}

async function loadAccount(req, includeRoster) {
  pruneSessions();
  const session = sessions.get(getCookie(req, 'solarian_session'));
  if (!session) return sharedOrigin ? loadVoltSession(req.get('authorization')) : null;

  const profile = { id: session.id, name: session.name };
  if (!includeRoster) return { profile };
  const holders = JSON.parse(await readFile(holdersPath, 'utf8'));
  const tokens = holders.filter((holder) => String(holder.discordId || '').trim() === session.id)
    .flatMap((holder) => holder.tokens || []);
  return { profile, tokens };
}

function walletSolarians(tokens) {
  const solarians = new Map();
  for (const token of tokens) {
    if (!token?.mint) continue;
    const { mint, mintNumber, name, title, level, luck, imageUrl } = catalog.fromWalletToken(token);
    const recognized = titleNames.get(normalizeTitle(title)) ||
      titleNames.get(normalizeTitle(getTitle(token.metadata?.attributes)));
    solarians.set(mint, { mint, mintNumber, name, title: recognized || title, level, luck, imageUrl });
  }
  return solarians;
}

site.get('/api/account/solarians', async (req, res) => {
  try {
    const account = await loadAccount(req, true);
    if (!account) return res.sendStatus(401);
    return res.json({ profile: account.profile, solarians: [...walletSolarians(account.tokens).values()] });
  } catch (error) {
    console.error('Could not read linked Solarians:', error.message);
    return res.status(503).json({ message: 'Your linked wallet roster is unavailable right now.' });
  }
});

site.get('/api/account/expedition', async (req, res) => {
  try {
    const account = await loadAccount(req, false);
    if (!account) return res.sendStatus(401);
    const result = await expedition.transact(account.profile);
    return res.json(result.board);
  } catch (error) {
    console.error('Could not load expedition:', error.message);
    return res.status(503).json({ message: 'The expedition board is unavailable. Try again shortly.' });
  }
});

site.post('/api/account/expedition', express.json({ limit: '4kb' }), async (req, res) => {
  if (!req.is('application/json')) return res.sendStatus(415);
  const { type, mint, track, round } = req.body || {};
  if (!['deploy', 'recall', 'resupply'].includes(type) || !Number.isSafeInteger(round) || round < 1 ||
      (type !== 'resupply' && (typeof mint !== 'string' || !/^[a-zA-Z0-9]{1,128}$/.test(mint))) ||
      (type === 'deploy' && (typeof track !== 'string' || !Object.hasOwn(TRACKS, track)))) {
    return res.status(400).json({ message: 'Choose a valid crew assignment.' });
  }
  try {
    const account = await loadAccount(req, type !== 'recall');
    if (!account) return res.sendStatus(401);
    const roster = account.tokens ? walletSolarians(account.tokens) : new Map();
    const result = await expedition.transact(account.profile, {
      type, mint, track, round, solarian: roster.get(mint), owned: roster,
    });
    if (result.error) return res.status(result.error.status).json({ message: result.error.message, board: result.board });
    return res.json(result.board);
  } catch (error) {
    console.error('Could not update expedition crew:', error.message);
    return res.status(503).json({ message: 'Could not update your crew. Try again shortly.' });
  }
});

site.all('/api/account/direct/:recipientId', express.json({ limit: '4kb' }), async (req, res) => {
  if (!['GET', 'POST'].includes(req.method)) return res.sendStatus(405);
  const token = chatToken(req);
  if (!token) return res.status(401).json({ message: 'Sign in with Volt to use direct messages.' });
  const { recipientId } = req.params;
  if (!/^\d{15,25}$/.test(recipientId)) return res.status(400).json({ message: 'Choose a valid recipient.' });
  const sending = req.method === 'POST';
  if (sending && !req.is('application/json')) return res.sendStatus(415);
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (sending && (!message || message.length > 500)) {
    return res.status(400).json({ message: 'Enter a message between 1 and 500 characters.' });
  }
  try {
    const response = await fetch(new URL(`/api/chat/direct/${recipientId}`, voltApiUrl), {
      method: req.method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(sending ? { body: JSON.stringify({ message }) } : {}),
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    const result = await response.json();
    return res.status(response.status).json(response.status === 401
      ? { message: 'Sign in with Volt to use direct messages.' } : result);
  } catch {
    return res.status(502).json({ message: 'Volt direct messages are unavailable. Try again shortly.' });
  }
});

site.get('/api/solarians/:mint/image', (req, res) => {
  const imageKey = catalog.findImageKey(catalog.mintIndex.get(req.params.mint));
  if (!imageKey) return res.sendStatus(404);
  res.set('Cache-Control', 'public, max-age=86400');
  return res.sendFile(path.join(imageDirectory, `${imageKey}.gif`));
});

function startWebServer() {
  return app.listen(port, host, (error) => {
    if (error) {
      console.error('Could not start Solarian Expeditions:', error.message);
      process.exitCode = 1;
      return;
    }
    console.log(`Solarian Expeditions: http://${host}:${port}${home}`);
  });
}

if (require.main === module) startWebServer();

module.exports = { app, startWebServer };
