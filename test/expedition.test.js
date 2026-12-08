const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createExpedition, ROLES } = require('../src/web/expedition');

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;
const start = Date.UTC(2026, 11, 7);
const pilot = { id: '123456789012345', name: 'Navigator' };
const teammate = { id: '123456789012346', name: 'Crewmate' };

async function fixture(t, goal) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'solarian-expedition-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let now = start;
  const filename = path.join(directory, 'round.json');
  const open = () => createExpedition(filename, { clock: () => now, goal });
  return { open, setTime: (elapsed) => { now = start + elapsed; } };
}

function deploy(mint, title, track = ROLES[title].track) {
  return { type: 'deploy', round: 1, mint, track, solarian: { name: mint, title } };
}

test('idle work is credited once, capped per shift, and survives restart and reassignment', async (t) => {
  const { open, setTime } = await fixture(t);
  const expedition = open();
  await expedition.transact(pilot, deploy('pilot', 'Pilot'));
  await expedition.transact(teammate, deploy('drone', 'Drone', 'operations'));
  setTime(80 * HOUR);
  const { board } = await expedition.transact(pilot);
  assert.equal(board.round.totals.survey, 144);
  assert.equal(board.round.totals.operations, 72);
  assert.equal(board.activeCount, 0);
  assert.equal(board.you.points, 144);
  assert.equal(board.needs, 'supplies');
  assert.equal(board.leaders[0].you, true);
  assert.equal(Object.keys(board.roles).length, 9);
  assert.deepEqual(board.titleStandings.find(({ title }) => title === 'Drone').deployed, [{
    solarian: 'drone', track: 'operations', active: false, explorer: 'Crewmate',
    recipientId: teammate.id, you: false,
  }]);
  assert.equal(board.titleStandings.find(({ title }) => title === 'Pilot').deployed[0].recipientId, null);

  const restarted = open();
  assert.deepEqual((await restarted.transact(pilot)).board, board);
  await restarted.transact(pilot, deploy('pilot', 'Pilot', 'supplies'));
  setTime(82 * HOUR);
  await restarted.transact(pilot, { type: 'recall', round: 1, mint: 'pilot' });
  const after = (await restarted.transact(pilot)).board;
  assert.deepEqual(after.you.tracks, { survey: 144, supplies: 2 });
  assert.equal(after.round.totals.operations, 72);
  assert.equal(after.crew.length, 0);
  assert.deepEqual(after.titleStandings.find(({ title }) => title === 'Pilot').deployed, []);
});

test('weekly milestones archive victories, failed rounds reset, and stale actions cannot change a new round', async (t) => {
  const { open, setTime } = await fixture(t, 8);
  const expedition = open();
  await expedition.transact(pilot, deploy('drone', 'Drone'));
  await expedition.transact(pilot, deploy('pilot', 'Pilot'));
  await expedition.transact(teammate, deploy('guard', 'Guard'));

  setTime(4 * HOUR);
  let { board } = await expedition.transact(pilot);
  assert.equal(board.round.milestones, 1);
  assert.equal(board.nextPhaseAt, start + WEEK);
  assert.equal(board.needs, null);
  setTime(3 * WEEK);
  ({ board } = await expedition.transact(pilot));
  assert.equal(board.round.success, true);
  assert.equal(board.round.milestones, 4);

  setTime(4 * WEEK);
  const stale = await expedition.transact(pilot, deploy('extra', 'Spy'));
  assert.equal(stale.error.status, 409);
  assert.equal(stale.board.round.number, 2);
  assert.equal(stale.board.crew.length, 0);
  assert.equal(stale.board.rank, null);
  assert.deepEqual(stale.board.round.totals, { supplies: 0, survey: 0, operations: 0 });
  assert.equal(stale.board.history[0].success, true);
  assert.equal(stale.board.history[0].discoveries.length, 4);
  assert.deepEqual(stale.board.history[0].you.titles, { Drone: 144, Pilot: 144 });
  assert.ok(!Object.hasOwn(stale.board.history[0], 'players'));

  setTime(8 * WEEK);
  ({ board } = await expedition.transact(pilot));
  assert.equal(board.round.number, 3);
  assert.equal(board.history[0].success, false);
  assert.equal(board.history[0].you, null);
});

test('concurrent crew changes enforce the roster limit and one active shift per mint', async (t) => {
  const { open, setTime } = await fixture(t);
  const expedition = open();
  const results = await Promise.all([
    expedition.transact(pilot, deploy('same', 'Pilot')),
    expedition.transact(teammate, deploy('same', 'Pilot')),
    expedition.transact(pilot, deploy('guard', 'Guard')),
    expedition.transact(pilot, deploy('spy', 'Spy')),
    expedition.transact(pilot, deploy('monitor', 'Monitor')),
  ]);
  assert.deepEqual(results.map(({ error }) => error?.status), [undefined, 409, undefined, undefined, 409]);
  setTime(72 * HOUR);
  await expedition.transact(pilot, { type: 'resupply', round: 1, owned: new Set(['spy']) });
  await expedition.transact(teammate, deploy('same', 'Pilot'));
  setTime(73 * HOUR);
  const { board } = await expedition.transact(pilot);
  assert.equal(board.activeCount, 2);
  assert.equal(board.crew.length, 2);
  assert.deepEqual(board.you.titles, { Pilot: 144, Guard: 144, Spy: 146 });
  assert.equal(board.round.totals.survey, 292);
});
