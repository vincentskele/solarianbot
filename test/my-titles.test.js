const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const command = require('../src/commands/my-titles');
const marketplace = require('../src/lib/marketplace');
const mints = require('../src/data/merged_mints.json');

const USER_ID = '123';
const tokenWithTitle = value => ({ metadata: { attributes: [{ trait_type: 'Title', value }] } });

test('my-titles combines holdings, deduplicates titles and shows a price or status for each missing title', async t => {
    const guard = mints.find(mint => mint.Entangled && mint.Attributes.some(attr =>
        attr.trait_type === 'Title' && attr.value === 'Guard'
    ));
    t.mock.method(fs, 'readFile', async () => JSON.stringify([
        { discordId: USER_ID, tokens: [tokenWithTitle('Drone'), tokenWithTitle(' drone ')] },
        { discordId: USER_ID, tokens: [{ mint: guard.Entangled, metadata: null }] },
        { discordId: '456', tokens: [tokenWithTitle('Commander')] },
    ]));

    const fetch = t.mock.method(marketplace, 'fetchLowestListing', async ({ value }) => {
        if (value === 'Spy') return null;
        if (value === 'Pilot') return { price: 1, tokenMint: guard.Entangled };
        return { price: value === 'Commander' ? 20 : 2.125, tokenMint: 'SaleMint' };
    });
    t.mock.method(console, 'error', () => {});

    const events = [];
    await command.execute({
        user: { id: USER_ID },
        isChatInputCommand: () => true,
        deferReply: async () => events.push('deferred'),
        editReply: async ({ embeds }) => events.push(embeds[0].toJSON().fields),
    });

    assert.equal(events[0], 'deferred');
    const [owned, heading, ...listings] = events[1];
    assert.match(owned.name, /2\/9/);
    assert.equal(owned.value, 'Drone · Guard');
    assert.match(heading.name, /missing titles/);
    assert.equal(fetch.mock.callCount(), 7);
    assert.ok(fetch.mock.calls.every(call => {
        const { type, value } = call.arguments[0];
        return type === 'Title' && !['Drone', 'Guard'].includes(value);
    }));
    assert.match(listings[0].value, /2\.125 SOL/);
    assert.match(listings[0].value, /magiceden\.io\/item-details\/SaleMint/);
    assert.equal(listings.find(listing => listing.name === 'Spy').value, 'No active listing');
    assert.equal(listings.find(listing => listing.name === 'Pilot').value, 'Listing lookup unavailable');
});

test('my-titles handles verified users omitted from the holdings export and users without a link', async t => {
    t.mock.method(fs, 'readFile', async filename => JSON.stringify(path.basename(filename) === 'verified.json'
        ? [{ discordId: USER_ID, walletAddress: 'linked-wallet' }]
        : []));
    const fetch = t.mock.method(marketplace, 'fetchLowestListing', async () => null);
    const reply = async payload => payload;

    const unlinked = await command.execute({ author: { id: '456' }, reply });
    assert.match(unlinked, /No linked wallet found/);
    assert.equal(fetch.mock.callCount(), 0);

    const { embeds } = await command.execute({ author: { id: USER_ID }, reply });
    assert.match(embeds[0].toJSON().fields[0].name, /0\/9/);
    assert.equal(fetch.mock.callCount(), 9);
});

test('my-titles skips the marketplace when all nine titles are owned', async t => {
    const titles = ['Administrator', 'Commander', 'Drone', 'Guard', 'Monitor', 'Pilot', 'Prospector', 'Spy', 'Squad Leader'];
    t.mock.method(fs, 'readFile', async () => JSON.stringify([{ discordId: USER_ID, tokens: titles.map(tokenWithTitle) }]));
    const fetch = t.mock.method(marketplace, 'fetchLowestListing', async () => null);

    const { embeds } = await command.execute({ author: { id: USER_ID }, reply: async payload => payload });
    const fields = embeds[0].toJSON().fields;
    assert.match(fields[0].name, /9\/9/);
    assert.equal(fields[1].name, 'Collection complete');
    assert.equal(fetch.mock.callCount(), 0);
});
