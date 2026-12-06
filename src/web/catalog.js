const fs = require('fs');
const path = require('path');

const TITLE_POWER = {
  Commander: 33.33,
  Spy: 8.21,
  Pilot: 4.62,
  Monitor: 3.59,
  Prospector: 3.33,
  Guard: 2.56,
  'Squad Leader': 2.21,
  Administrator: 1.56,
  Drone: 1,
};

function attributesToObject(attributes = []) {
  return attributes.reduce((result, attribute) => {
    if (attribute?.trait_type) result[attribute.trait_type] = attribute.value;
    return result;
  }, {});
}

function readStat(value) {
  if (value == null || String(value).trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function createCatalog(rows, imageDirectory) {
  const mintIndex = new Map();
  const mintNumberIndex = new Map();
  const rankIndex = new Map();

  for (const row of rows) {
    if (row.Mint) mintIndex.set(row.Mint, row);
    if (row.Entangled) mintIndex.set(row.Entangled, row);
    mintNumberIndex.set(Number(row.MintNumber), row);
    const traits = attributesToObject(row.Attributes);
    if (traits['Ranking #']) rankIndex.set(Number(traits['Ranking #']), row);
  }

  function findImageKey(row) {
    if (!row || !imageDirectory) return null;
    return [row.Entangled, row.Mint].find((key) => (
      key && fs.existsSync(path.join(imageDirectory, `${key}.gif`))
    )) || null;
  }

  function serialize(row, fallback = {}) {
    if (!row) return null;
    const attributes = row.Attributes || fallback.attributes || [];
    const traits = attributesToObject(attributes);
    const mint = row.Mint || fallback.mint;
    return {
      mint,
      entangledMint: row.Entangled || null,
      mintNumber: Number(row.MintNumber || traits['Mint #']) || null,
      name: row.Name || fallback.name || `Solarian #${traits['Mint #'] || '?'}`,
      title: traits.Title || 'Unknown',
      rank: Number(traits['Ranking #']) || null,
      level: readStat(traits.Level) ?? fallback.level ?? null,
      luck: readStat(traits.Luck) ?? fallback.luck ?? null,
      rarity: traits['Average Rarity'] || null,
      attributes,
      traits,
      imageUrl: mint && findImageKey(row)
        ? `/api/solarians/${encodeURIComponent(mint)}/image`
        : fallback.imageUrl || null,
    };
  }

  function fromWalletToken(token = {}) {
    const row = mintIndex.get(token.mint);
    const attributes = token.metadata?.attributes || [];
    const traits = attributesToObject(attributes);
    if (row) return serialize(row, {
      imageUrl: token.metadata?.image || null,
      level: readStat(traits.Level),
      luck: readStat(traits.Luck),
    });
    return {
      mint: token.mint,
      entangledMint: null,
      mintNumber: Number(traits['Mint #']) || null,
      name: token.metadata?.name || `Solarian #${traits['Mint #'] || '?'}`,
      title: traits.Title || 'Unknown',
      rank: Number(traits['Ranking #']) || null,
      level: readStat(traits.Level),
      luck: readStat(traits.Luck),
      rarity: traits['Average Rarity'] || null,
      attributes,
      traits,
      imageUrl: token.metadata?.image || null,
    };
  }

  function summarize(solarians = []) {
    const titles = {};
    let votingPower = 0;
    for (const solarian of solarians) {
      const title = solarian.title || 'Unknown';
      titles[title] = (titles[title] || 0) + 1;
      votingPower += TITLE_POWER[title] || 0;
    }
    return { total: solarians.length, votingPower: Number(votingPower.toFixed(2)), titles };
  }

  return {
    rows,
    mintIndex,
    mintNumberIndex,
    rankIndex,
    serialize,
    fromWalletToken,
    findImageKey,
    summarize,
  };
}

module.exports = { TITLE_POWER, attributesToObject, createCatalog };
