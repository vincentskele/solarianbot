const fs = require('node:fs');
const path = require('node:path');
const mints = require('../data/merged_mints.json');
const { buildTraitCatalog } = require('./trait-catalog');
const { createCatalog } = require('../web/catalog');

const imageDirectory = path.resolve(__dirname, '../data/img');
const catalog = createCatalog(mints, imageDirectory);
const traits = buildTraitCatalog(mints);

function imageFor(row) {
    const key = catalog.findImageKey(row);
    return key ? path.join(imageDirectory, key + '.gif') : null;
}

async function readHolders() {
    const filename = process.env.ROBO_CHECK_HOLDERS_PATH ||
        path.resolve(__dirname, '../../../robo-check/src/data/holders.json');
    const holders = JSON.parse(await fs.promises.readFile(filename, 'utf8'));
    if (!Array.isArray(holders)) throw new Error('Invalid Robo Check holdings snapshot');
    return holders;
}

function uniqueTokens(records) {
    const tokens = new Map();
    for (const record of records) {
        for (const token of record.tokens || []) {
            if (!token?.mint) continue;
            const row = catalog.mintIndex.get(token.mint);
            tokens.set(row?.Mint || token.mint, {
                row,
                attributes: row?.Attributes || token.metadata?.attributes || [],
            });
        }
    }
    return [...tokens.values()];
}

module.exports = { catalog, imageFor, readHolders, traits, uniqueTokens };
