const { SlashCommandBuilder } = require('discord.js');
const missingTitles = require('./my-titles');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('squad')
        .setDescription('Check your nine Solarian titles and find the cheapest missing ones'),
    execute: missingTitles.execute,
};
