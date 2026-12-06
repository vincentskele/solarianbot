const { SlashCommandBuilder } = require('discord.js');
const solarian = require('./solarian');
const { catalog } = require('../lib/collection');

module.exports = {
    name: 'rank',
    prefixPattern: /^rank(\d+)$/i,
    description: 'View details about a Solarian by its rank',
    data: new SlashCommandBuilder()
        .setName('rank')
        .setDescription('View details about a Solarian by rank')
        .addIntegerOption(option => option
            .setName('rank_number')
            .setDescription('The rank number to view')
            .setMinValue(1)
            .setRequired(true)),
    execute(context) {
        const rankNumber = context.options
            ? context.options.getInteger('rank_number')
            : Number(context.args?.[0]);
        const row = catalog.rankIndex.get(rankNumber);

        if (!row) return context.reply('Enter a valid Solarian rank.');
        return solarian.sendDetails(context, row);
    },
};
