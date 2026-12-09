const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { loadCommands } = require('../src/lib/commands');
const { catalog, imageFor } = require('../src/lib/collection');

test('/wallet shows one GIF at a time and moves between owned Solarians', async t => {
    const rows = catalog.rows.filter(row => imageFor(row)).slice(0, 2);
    assert.equal(rows.length, 2, 'test requires two local GIFs');
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'solarian-wallet-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filename = path.join(directory, 'holders.json');
    fs.writeFileSync(filename, JSON.stringify([{ discordId: '123456789012345678',
        walletAddress: '11111111111111111111111111111111',
        tokens: rows.map(row => ({ mint: row.Mint })) }]));
    const original = process.env.ROBO_CHECK_HOLDERS_PATH;
    process.env.ROBO_CHECK_HOLDERS_PATH = filename;
    t.after(() => {
        if (original === undefined) delete process.env.ROBO_CHECK_HOLDERS_PATH;
        else process.env.ROBO_CHECK_HOLDERS_PATH = original;
    });

    const edits = [];
    const collector = new EventEmitter();
    let options;
    const message = {
        createMessageComponentCollector(value) { options = value; return collector; },
        async edit(payload) { edits.push(payload); },
    };
    let first;
    await loadCommands().get('wallet').execute({
        user: { id: '123456789012345678' },
        options: { getString: () => null },
        reply(payload) { first = payload; return message; },
    });
    assert.equal(first.files.length, 1);
    assert.equal(first.files[0].attachment, imageFor(rows[0]));
    assert.equal(first.embeds[0].data.footer.text, 'Solarian 1 of 2');
    assert.equal(first.embeds[0].data.image.url, 'attachment://solarian.gif');
    assert.equal(options.time, 600000);

    const next = { customId: 'next', user: { id: '123456789012345678' },
        async deferUpdate() {} };
    assert.equal(options.filter(next), true);
    collector.emit('collect', next);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(edits.length, 1);
    assert.equal(edits[0].files[0].attachment, imageFor(rows[1]));
    assert.equal(edits[0].embeds[0].data.footer.text, 'Solarian 2 of 2');
    assert.deepEqual(edits[0].attachments, []);
});
