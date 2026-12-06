const test = require('node:test');
const assert = require('node:assert/strict');
const command = require('../src/commands/list-attributes');

test('/attributes lists only the requested categories and unique-value counts', async () => {
    let reply;
    await command.execute({ reply: value => { reply = value; } });

    assert.equal(reply, [
        '**ANTENNA** [134]',
        '**EYES** [165]',
        '**FEET** [162]',
        '**HANDS** [172]',
        '**HEAD** [174]',
        '**LEVEL** [100]',
        '**LUCK** [100]',
        '**MOUTH** [111]',
        '**SCENE** [180]',
        '**TITLE** [9]',
        '**TORSO** [177]',
    ].join('\n'));
});
