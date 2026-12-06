const test = require('node:test');
const assert = require('node:assert/strict');
const { createCatalog } = require('../src/web/catalog');

const rows = [{
  Mint: 'primary-mint',
  Entangled: 'entangled-mint',
  MintNumber: 42,
  Name: 'XR-42 the tested',
  Attributes: [
    { trait_type: 'Title', value: 'Commander' },
    { trait_type: 'Ranking #', value: '7' },
    { trait_type: 'Luck', value: '88' },
  ],
}];

test('web catalog indexes both canonical and entangled mints', () => {
  const catalog = createCatalog(rows);
  assert.equal(catalog.mintIndex.get('primary-mint'), rows[0]);
  assert.equal(catalog.mintIndex.get('entangled-mint'), rows[0]);
  assert.equal(catalog.mintNumberIndex.get(42), rows[0]);
  assert.equal(catalog.rankIndex.get(7), rows[0]);
});

test('web catalog serializes traits and wallet fallbacks', () => {
  const catalog = createCatalog(rows);
  const solarian = catalog.serialize(rows[0]);
  assert.equal(solarian.title, 'Commander');
  assert.equal(solarian.luck, 88);
  assert.equal(solarian.imageUrl, null);
  assert.equal(catalog.fromWalletToken({
    mint: 'entangled-mint',
    metadata: { attributes: [{ trait_type: 'Level', value: '0' }] },
  }).level, 0);

  const fallback = catalog.fromWalletToken({
    mint: 'unindexed',
    metadata: { image: 'https://example.test/robot.gif', attributes: [{ trait_type: 'Title', value: 'Drone' }] },
  });
  assert.equal(fallback.title, 'Drone');
  assert.equal(fallback.imageUrl, 'https://example.test/robot.gif');
});

test('web catalog calculates title counts and voting power', () => {
  const catalog = createCatalog(rows);
  assert.deepEqual(catalog.summarize([
    { title: 'Commander' },
    { title: 'Guard' },
    { title: 'Guard' },
  ]), {
    total: 3,
    votingPower: 38.45,
    titles: { Commander: 1, Guard: 2 },
  });
});
