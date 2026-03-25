const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const fs = require('fs');
const path = require('path');

const holdersFilePath = path.resolve(__dirname, '../../../robo-check/src/data/holders.json');

const TITLE_POWER = [
  { key: 'COMMANDER', label: 'Commander', drones: 33.33, index: 0.13 },
  { key: 'SPY', label: 'Spy', drones: 8.21, index: 0.032 },
  { key: 'PILOT', label: 'Pilot', drones: 4.62, index: 0.018 },
  { key: 'MONITOR', label: 'Monitor', drones: 3.59, index: 0.014 },
  { key: 'PROSPECTOR', label: 'Prospector', drones: 3.33, index: 0.013 },
  { key: 'GUARD', label: 'Guard', drones: 2.56, index: 0.010 },
  { key: 'SQUAD LEADER', label: 'Squad Leader', drones: 2.21, index: 0.0086 },
  { key: 'ADMINISTRATOR', label: 'Administrator', drones: 1.56, index: 0.0061 },
  { key: 'DRONE', label: 'Drone', drones: 1.0, index: 0.0039 },
];

const TITLE_LOOKUP = new Map(TITLE_POWER.map(item => [item.key, item]));

const normalizeTitle = (value) => {
  if (!value) return null;
  return value.toString().trim().replace(/\s+/g, ' ').toUpperCase();
};

const getTokenTitle = (token) => {
  const attrs = token?.metadata?.attributes;
  if (!Array.isArray(attrs)) return null;
  const titleAttr = attrs.find(attr => typeof attr?.trait_type === 'string' && attr.trait_type.toLowerCase() === 'title');
  return titleAttr?.value || null;
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName('holdings')
    .setDescription('Shows total voting power and title counts for a wallet')
    .addStringOption(option =>
      option.setName('wallet')
        .setDescription('Solana wallet address (optional, auto-detected if linked)')
        .setRequired(false)
    ),

  async execute(context) {
    try {
      if (!fs.existsSync(holdersFilePath)) {
        return await context.reply('⚠️ Holders data is not available.');
      }

      const rawData = fs.readFileSync(holdersFilePath, 'utf-8');
      const holdersData = JSON.parse(rawData);

      let walletAddress = context.options ? context.options.getString('wallet') : context.args?.[0];

      if (!walletAddress) {
        const userId = context.user ? context.user.id : context.author.id;
        const linkedHolder = holdersData.find(h => h.discordId === userId);
        if (linkedHolder) {
          walletAddress = linkedHolder.walletAddress;
        } else {
          return await context.reply('⚠️ No linked wallet found. Please provide your wallet address manually.');
        }
      }

      const holder = holdersData.find(h => h.walletAddress === walletAddress);

      if (!holder || !Array.isArray(holder.tokens)) {
        return await context.reply('❌ No holdings found for your wallet.');
      }

      const tokens = holder.tokens;
      if (tokens.length === 0) {
        return await context.reply('📦 No Solarians owned.');
      }

      const counts = new Map();
      let unknownCount = 0;

      for (const token of tokens) {
        const titleValue = getTokenTitle(token);
        const key = normalizeTitle(titleValue);
        if (!key) {
          unknownCount++;
          continue;
        }
        counts.set(key, (counts.get(key) || 0) + 1);
      }

      let totalDrones = 0;
      let totalIndex = 0;

      for (const [key, count] of counts.entries()) {
        const power = TITLE_LOOKUP.get(key);
        if (!power) continue;
        totalDrones += power.drones * count;
        totalIndex += power.index * count;
      }

      const embed = new EmbedBuilder()
        .setColor(0xE69349)
        .setTitle('Holdings Summary')
        .setDescription(
          `📦 **Total Solarians:** ${tokens.length}\n` +
          `⚡ **Total Voting Power:** ${totalDrones.toFixed(2)} Drones\n` +
          `📈 **Voting Power Index:** ${totalIndex.toFixed(4)}`
        );

      const fields = [];

      for (const item of TITLE_POWER) {
        const count = counts.get(item.key) || 0;
        if (count === 0) continue;
        fields.push({
          name: item.label,
          value: `Amount: ${count}`,
          inline: true,
        });
      }

      if (unknownCount > 0) {
        fields.push({
          name: 'Unknown Title',
          value: `Amount: ${unknownCount}`,
          inline: true,
        });
      }

      if (fields.length === 0) {
        return await context.reply('⚠️ No titled Solarians found in this wallet.');
      }

      embed.addFields(fields);

      return await context.reply({ embeds: [embed] });
    } catch (error) {
      console.error('Error executing holdings command:', error);
      await context.reply('⚠️ An error occurred while retrieving holdings data.');
    }
  }
};
