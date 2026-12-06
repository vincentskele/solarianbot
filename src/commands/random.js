const { SlashCommandBuilder } = require('discord.js');
const solarian = require('./solarian');
const { catalog } = require('../lib/collection');

module.exports = {
    aliases: ['random'],
    data: new SlashCommandBuilder()
        .setName('randomsolarian')
        .setDescription('Shows a random Solarian and its details'),
    execute(context) {
        const row = catalog.rows[Math.floor(Math.random() * catalog.rows.length)];
        return solarian.sendDetails(context, row);
    },
};
