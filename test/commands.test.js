const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadCommands, resolvePrefix } = require('../src/lib/commands');
const { fetchTopSales } = require('../src/lib/marketplace');
const { fetchVoltProfile } = require('../src/lib/volt-profile');

test('the command sheet names register and route to the correct handlers', () => {
    const commands = loadCommands();
    const required = [
        'solarians', 'mintinfo', 'mintdate', 'topsales', 'solarian', 'randomsolarian', 'rank',
        'attributes', 'titles', 'solariaprime', 'mysolarians', 'countsolarians', 'solariangif',
        'solariansof', 'wallet', 'leaderboardholders', 'leaderboardattributes', 'leaderboard', 'prime',
        'floor', 'missingtitles', 'squad', 'cheapest', 'administrator', 'commander', 'drone', 'guard',
        'monitor', 'pilot', 'prospector', 'spy', 'squadleader', 'ping', 'randomattribute',
        'commands',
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
        ['wallet', 'wallet', []],
        ['squad', 'squad', []],
    ];
    for (const [phrase, name, args] of phrases) {
        const resolved = resolvePrefix(commands, phrase);
        assert.equal(resolved.command, commands.get(name), phrase);
        assert.deepEqual(resolved.args, args);
    }
});

test('/commands lists every registered command with its description', async () => {
    const commands = loadCommands();
    assert.equal(resolvePrefix(commands, 'commands').command, commands.get('commands'));
    let payload;
    await commands.get('commands').execute({ reply: value => { payload = value; } });
    const embed = payload.embeds[0].toJSON();
    const listed = [...embed.description.matchAll(/\*\*\/(\w+)\*\* — (.+)/g)];
    assert.deepEqual(listed.map(match => match[1]).sort(), [...commands.keys()].sort());
    for (const [, name, description] of listed) {
        assert.equal(description, commands.get(name).data.description);
    }
    assert.ok(embed.description.length <= 4096);
});

test('/squad uses the title checklist and missing-title floor listings', () => {
    const commands = loadCommands();
    assert.equal(commands.get('squad').execute, commands.get('missingtitles').execute);
});

test('/solarians loads the requesting account from Volt and reports an empty profile', async t => {
    const originalSecret = process.env.VOLT_JWT_SECRET;
    const originalUrl = process.env.VOLT_API_URL;
    process.env.VOLT_JWT_SECRET = 'test-secret';
    process.env.VOLT_API_URL = 'http://volt.test:3003';
    t.after(() => {
        if (originalSecret === undefined) delete process.env.VOLT_JWT_SECRET;
        else process.env.VOLT_JWT_SECRET = originalSecret;
        if (originalUrl === undefined) delete process.env.VOLT_API_URL;
        else process.env.VOLT_API_URL = originalUrl;
    });
    let requestedUrl;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        requestedUrl = url;
        assert.match(options.headers.Authorization, /^Bearer [^.]+\.[^.]+\.[^.]+$/);
        return {
            ok: true,
            json: async () => ({ discordId: '123456789012345678', tokens: [] }),
        };
    });
    const command = loadCommands().get('solarians');
    let payload;
    await command.execute({
        user: { id: '123456789012345678' },
        reply: value => { payload = value; },
    });

    assert.equal(String(requestedUrl), 'http://volt.test:3003/api/holder/123456789012345678');
    assert.equal(payload, 'No Solarians were found on this Volt profile.');
});

test('Volt profile lookup uses its local snapshot when the default API refuses the connection', async t => {
    const configPath = '/test/volt/.env';
    const snapshotPath = '/test/volt/holders.json';
    t.mock.method(fs, 'readFileSync', (filename) => {
        assert.equal(filename, configPath);
        return Buffer.from(`JWT_SECRET=test-secret\nROBO_CHECK_HOLDERS_PATH=${snapshotPath}\n`);
    });
    const originalConfigPath = process.env.VOLT_ENV_PATH;
    const originalUrl = process.env.VOLT_API_URL;
    process.env.VOLT_ENV_PATH = configPath;
    delete process.env.VOLT_API_URL;
    t.after(() => {
        if (originalConfigPath === undefined) delete process.env.VOLT_ENV_PATH;
        else process.env.VOLT_ENV_PATH = originalConfigPath;
        if (originalUrl !== undefined) process.env.VOLT_API_URL = originalUrl;
    });
    const holder = { discordId: '123456789012345678', tokens: [{ mint: 'test-mint' }] };
    t.mock.method(fs.promises, 'readFile', async filename => {
        assert.equal(filename, snapshotPath);
        return JSON.stringify([{ discordId: '987654321098765432', tokens: [] }, holder]);
    });
    const profile = await fetchVoltProfile(holder.discordId, {
        async fetchImpl(url) {
            assert.equal(url.origin, 'http://127.0.0.1:3003');
            throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
        },
    });
    assert.deepEqual(profile, holder);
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
