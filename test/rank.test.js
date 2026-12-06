const test = require('node:test');
const assert = require('node:assert/strict');
const rank = require('../src/commands/rank');
const { catalog } = require('../src/lib/collection');

test('/rank replies with the standard Solarian detail embed', async () => {
    const [rankNumber, row] = catalog.rankIndex.entries().next().value;
    let payload;

    await rank.execute({
        options: { getInteger: name => name === 'rank_number' ? rankNumber : null },
        reply: value => { payload = value; },
    });

    assert.equal(payload.embeds.length, 1);
    assert.equal(payload.embeds[0].toJSON().color, 0xe0aa3e);
    assert.equal(payload.embeds[0].toJSON().author.name, `Solarian #${row.MintNumber}`);
    assert.equal(payload.embeds[0].toJSON().title, row.Name);
    assert.ok(Array.isArray(payload.files));
});
