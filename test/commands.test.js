const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadCommands, resolvePrefix } = require('../src/lib/commands');
const { fetchTopSales } = require('../src/lib/marketplace');

test('the command sheet names register and route to the correct handlers', () => {
    const commands = loadCommands();
    const required = [
        'solarians', 'mintinfo', 'mintdate', 'topsales', 'solarian', 'randomsolarian', 'rank',
        'attributes', 'titles', 'solariaprime', 'mysolarians', 'countsolarians', 'solariangif',
        'solariansof', 'leaderboardholders', 'leaderboardattributes', 'leaderboard', 'prime',
        'floor', 'missingtitles', 'cheapest', 'administrator', 'commander', 'drone', 'guard',
        'monitor', 'pilot', 'prospector', 'spy', 'squadleader', 'ping', 'randomattribute',
    ];
    for (const name of required) assert.equal(commands.get(name).data.toJSON().name, name);
    const phrases = [
        ['solarian1234', 'solarian', ['1234']],
        ['SOLARIAN1234GIF', 'solariangif', ['1234']],
        ['rank1234', 'rank', ['1234']],
        ['squad leader', 'squadleader', []],
        ['my-titles', 'missingtitles', []],
        ['leaderboard(Scene: crates 7)', 'leaderboard', ['Scene: crates 7']],
        ['mysolarians Squad Leader', 'mysolarians', ['Squad', 'Leader']],
    ];
    for (const [phrase, name, args] of phrases) {
        const resolved = resolvePrefix(commands, phrase);
        assert.equal(resolved.command, commands.get(name), phrase);
        assert.deepEqual(resolved.args, args);
    }
});

test('/solarians reports when the requesting account has no holdings', async t => {
    t.mock.method(fs.promises, 'readFile', async () => '[]');
    const command = loadCommands().get('solarians');
    let payload;
    await command.execute({
        user: { id: '123456789012345678' },
        reply: value => { payload = value; },
    });

    assert.equal(payload, 'No Solarians were found for this account in Robo Check.');
});

test('/mintdate replies with its image and only the elapsed time', async () => {
    const command = loadCommands().get('mintdate');
    let payload;
    await command.execute({ reply: value => { payload = value; } });

    assert.match(payload.content, /^\d+ years?, \d+ months?, \d+ days?, \d+ hours?$/);
    assert.deepEqual(payload.files, [{
        attachment: path.join(__dirname, '../src/assets/mintdate.png'),
        name: 'mintdate.png',
    }]);
    assert.equal(fs.existsSync(payload.files[0].attachment), true, 'mintdate attachment must exist');
});

test('/titles replies with the title chart and no text', async () => {
    const command = loadCommands().get('titles');
    let payload;
    await command.execute({ reply: value => { payload = value; } });

    assert.deepEqual(payload, {
        files: [{
            attachment: path.join(__dirname, '../src/assets/titles.png'),
            name: 'titles.png',
        }],
    });
});

test('top sales filters out listings, deduplicates purchases, and returns the five highest prices', async () => {
    const purchases = [1, 10, 2, 5, 6, 20].map(price => ({
        type: 'buyNow', signature: 'signature-' + price, tokenMint: 'mint-' + price, price,
    }));
    const result = await fetchTopSales({
        fetchImpl: async url => {
            assert.equal(url.searchParams.get('type'), 'buyNow');
            return { ok: true, json: async () => [
                ...purchases, purchases[5], { ...purchases[0], type: 'list', price: 100 },
            ] };
        },
    });
    assert.equal(result.scanned, 6);
    assert.deepEqual(result.sales.map(sale => sale.price), [20, 10, 6, 5, 2]);
});
