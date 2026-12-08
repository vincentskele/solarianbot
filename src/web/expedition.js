const { mkdir, readFile, rename, writeFile } = require('node:fs/promises');
const path = require('node:path');

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;
const ROUND = 4 * WEEK;
const SHIFT = 72 * HOUR;
const CREW_LIMIT = 3;
const TRACKS = {
  supplies: 'Supplies',
  survey: 'Survey',
  operations: 'Operations',
};
const ROLES = {
  Drone: { track: 'supplies', output: 'Field equipment', job: 'Builds field equipment' },
  Prospector: { track: 'supplies', output: 'Recovered fuel', job: 'Recovers fuel and materials' },
  Administrator: { track: 'supplies', output: 'Supply deliveries', job: 'Keeps the supply routes running' },
  Pilot: { track: 'survey', output: 'Flight charts', job: 'Charts flight paths' },
  Monitor: { track: 'survey', output: 'Sector scans', job: 'Scans the surrounding sectors' },
  Spy: { track: 'survey', output: 'Recon reports', job: 'Finds hidden routes and hazards' },
  Guard: { track: 'operations', output: 'Patrols', job: 'Protects the expedition crew' },
  'Squad Leader': { track: 'operations', output: 'Field support', job: 'Organizes field teams' },
  Commander: { track: 'operations', output: 'Mission plans', job: 'Coordinates the final approach' },
};
const PHASES = [
  { name: 'Survey Dustfall', site: 'dustfall', lore: 'An old relay points to a signal beneath Verdant Moon.' },
  { name: 'Establish an Outpost', site: 'verdant', lore: 'The outpost relays a safe route through the Glass Rift.' },
  { name: 'Cross the Glass Rift', site: 'rift', lore: 'The crew reaches Silent Citadel and locates the Dust Warden.' },
  { name: 'Disable the Dust Warden', site: 'citadel', lore: 'The Warden goes quiet. The Solar Crown answers the expedition’s signal.' },
];

function newRound(number, startsAt, goal) {
  return {
    number, startsAt, endsAt: startsAt + ROUND, updatedAt: startsAt, goal,
    crew: {}, players: {}, activity: [], milestones: [],
    totals: Object.fromEntries(Object.keys(TRACKS).map((track) => [track, 0])),
  };
}

function addActivity(round, text, at) {
  round.activity.push({ text, at });
  round.activity.sort((a, b) => a.at - b.at);
  if (round.activity.length > 25) round.activity.shift();
}

function advance(round, until) {
  // Accrue between shift expirations so delayed reads and restarts credit the same work.
  const end = Math.min(until, round.endsAt);
  while (round.updatedAt < end) {
    const from = round.updatedAt;
    const active = Object.values(round.crew).filter((member) => member.expiresAt > from);
    const next = active.reduce((time, member) => Math.min(time, member.expiresAt), end);
    const before = { ...round.totals };
    for (const member of active) {
      const work = (next - from) * (ROLES[member.title].track === member.track ? 2 : 1);
      const player = round.players[member.playerId];
      player.titles[member.title] = (player.titles[member.title] || 0) + work;
      player.tracks[member.track] = (player.tracks[member.track] || 0) + work;
      player.total += work;
      round.totals[member.track] += work;
    }
    for (let index = round.milestones.length; index < PHASES.length; index++) {
      const target = round.goal * HOUR * (index + 1) / PHASES.length;
      const earliest = round.startsAt + index * WEEK;
      if (earliest > next || Object.values(round.totals).some((work) => work < target)) break;
      const reachedAt = Math.max(earliest, ...Object.keys(TRACKS).map((track) => {
        if (before[track] >= target) return from;
        const share = (target - before[track]) / (round.totals[track] - before[track]);
        return from + Math.ceil(share * (next - from));
      }));
      round.milestones.push(reachedAt);
      addActivity(round, PHASES[index].lore, reachedAt);
    }
    round.updatedAt = next;
  }
}

function score(work) {
  return Math.floor(work / HOUR * 10) / 10;
}

function scores(totals) {
  return Object.fromEntries(Object.entries(totals).map(([key, work]) => [key, score(work)]));
}

function participantView(player) {
  if (!player) return null;
  return { points: score(player.total), titles: scores(player.titles), tracks: scores(player.tracks) };
}

function rankPlayers(round) {
  return Object.entries(round.players).filter(([, player]) => player.total > 0)
    .sort(([idA, a], [idB, b]) => b.total - a.total || idA.localeCompare(idB));
}

function summarizeRound(round) {
  return {
    number: round.number, startsAt: round.startsAt, endsAt: round.endsAt,
    success: round.milestones.length === PHASES.length,
    milestones: round.milestones.length, contributors: rankPlayers(round).length,
    totals: scores(round.totals), goal: round.goal,
  };
}

function board(state, playerId, now) {
  const { current: round } = state;
  const crew = Object.values(round.crew);
  const active = crew.filter((member) => member.expiresAt > now);
  const ranked = rankPlayers(round);
  const playerRank = ranked.findIndex(([id]) => id === playerId);
  const titleTotals = Object.fromEntries(Object.keys(ROLES).map((title) => [title, 0]));
  for (const player of Object.values(round.players)) {
    for (const [title, work] of Object.entries(player.titles)) titleTotals[title] += work;
  }
  const phase = Math.min(round.milestones.length, PHASES.length - 1);
  const phaseTarget = round.goal * (phase + 1) / PHASES.length;
  const needs = Object.keys(TRACKS).filter((track) => round.totals[track] < phaseTarget * HOUR)
    .sort((a, b) => round.totals[a] - round.totals[b]);
  return {
    now, round: summarizeRound(round), phase, phaseTarget, needs: needs[0] || null,
    nextPhaseAt: round.startsAt + phase * WEEK,
    tracks: TRACKS, roles: ROLES, phases: PHASES.map(({ name, site, lore }, index) => ({
      name, site, ...(index < round.milestones.length ? { lore } : {}),
    })),
    activeCount: active.length, activePlayers: new Set(active.map(({ playerId }) => playerId)).size,
    titleStandings: Object.keys(ROLES).map((title) => ({
      title, points: score(titleTotals[title]), active: active.filter((member) => member.title === title).length,
      deployed: crew.filter((member) => member.title === title).map((member) => ({
        solarian: member.name, track: member.track, active: member.expiresAt > now,
        explorer: round.players[member.playerId].name,
        recipientId: member.playerId === playerId ? null : member.playerId,
        you: member.playerId === playerId,
      })),
    })).sort((a, b) => b.points - a.points || b.active - a.active),
    leaders: ranked.slice(0, 10).map(([id, player]) => ({
      name: player.name, points: score(player.total), you: id === playerId,
    })),
    you: participantView(round.players[playerId]), rank: playerRank < 0 ? null : playerRank + 1,
    crew: crew.filter((member) => member.playerId === playerId).map(({ playerId: _id, ...member }) => member),
    crewLimit: CREW_LIMIT, shiftHours: SHIFT / HOUR,
    activity: [...round.activity].reverse(),
    history: state.history.map(({ players, ...result }) => ({ ...result, you: players[playerId] || null })),
  };
}

function createExpedition(filename, { clock = Date.now, goal = 360 } = {}) {
  let queue = Promise.resolve();
  let saved;

  async function load() {
    if (saved) return saved;
    try {
      saved = JSON.parse(await readFile(filename, 'utf8'));
      return saved;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }
  }

  async function save(state) {
    await mkdir(path.dirname(filename), { recursive: true });
    await writeFile(filename + '.tmp', JSON.stringify(state), { mode: 0o600 });
    await rename(filename + '.tmp', filename);
    saved = state;
  }

  function transact(profile, action) {
    const operation = queue.then(async () => {
      const previous = await load();
      const now = Math.max(clock(), previous?.current.updatedAt || 0);
      const state = {
        current: previous ? structuredClone(previous.current) : newRound(1, now, goal),
        history: previous ? [...previous.history] : [],
      };
      advance(state.current, now);
      if (now >= state.current.endsAt) {
        const round = state.current;
        state.history.unshift({
          ...summarizeRound(round),
          discoveries: PHASES.slice(0, round.milestones.length).map(({ lore }) => lore),
          players: Object.fromEntries(rankPlayers(round).map(([id, player]) => [id, participantView(player)])),
        });
        const elapsed = Math.floor((now - round.startsAt) / ROUND);
        state.current = newRound(round.number + elapsed, round.startsAt + elapsed * ROUND, goal);
        advance(state.current, now);
      }
      const changedRound = !previous || previous.current.number !== state.current.number;
      const error = action ? applyAction(state.current, profile, action, now) : null;
      // Reads project offline progress. Mutations and rollover checkpoint it.
      if (changedRound || (action && !error)) await save(state);
      return { error, board: board(state, profile.id, now) };
    });
    queue = operation.catch(() => {});
    return operation;
  }

  return { transact };
}

function applyAction(round, profile, action, now) {
  if (action.round !== round.number) return { status: 409, message: 'A new round has started. Review the new expedition before deploying.' };
  const name = String(profile.name || 'Solarian').slice(0, 80);
  const crew = Object.values(round.crew).filter((member) => member.playerId === profile.id);
  if (action.type === 'resupply') {
    if (!crew.length) return { status: 409, message: 'Deploy a Solarian before resupplying.' };
    const owned = crew.filter(({ mint }) => action.owned.has(mint));
    if (!owned.length) return { status: 403, message: 'Your deployed crew is no longer in your linked wallet.' };
    const renewed = owned.filter(({ expiresAt }) => expiresAt <= now + SHIFT - 60_000);
    if (renewed.length) {
      for (const member of renewed) member.expiresAt = now + SHIFT;
      addActivity(round, `${name} resupplied ${renewed.length} deployed Solarian${renewed.length === 1 ? '' : 's'}.`, now);
    }
    return null;
  }

  const existing = Object.hasOwn(round.crew, action.mint) ? round.crew[action.mint] : null;
  if (action.type === 'recall') {
    if (existing?.playerId === profile.id) {
      delete round.crew[action.mint];
      addActivity(round, `${name} recalled a ${existing.title}.`, now);
    }
    return null;
  }

  const solarian = action.solarian;
  if (!solarian || !Object.hasOwn(ROLES, solarian.title)) {
    return { status: 403, message: 'Choose a Solarian with a recognized title from your linked wallet.' };
  }
  if (existing && existing.playerId !== profile.id && existing.expiresAt > now) {
    return { status: 409, message: 'This Solarian is already on an active shift.' };
  }
  if (existing?.playerId !== profile.id && crew.length >= CREW_LIMIT) {
    return { status: 409, message: `All ${CREW_LIMIT} crew slots are in use. Recall a Solarian to free a slot.` };
  }
  if (existing?.playerId === profile.id && existing.track === action.track && existing.expiresAt > now) return null;

  const player = round.players[profile.id] ||= { name, total: 0, titles: {}, tracks: {} };
  player.name = name;
  round.crew[action.mint] = {
    playerId: profile.id, mint: action.mint, name: String(solarian.name).slice(0, 120),
    title: solarian.title, track: action.track, expiresAt: now + SHIFT,
  };
  addActivity(round, `${name} assigned a ${solarian.title} to ${TRACKS[action.track]}.`, now);
  return null;
}

module.exports = { createExpedition, TRACKS, ROLES };
