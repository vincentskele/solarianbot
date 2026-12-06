const { REST, Routes } = require('discord.js');
const path = require('node:path');
const { loadCommands } = require('../lib/commands');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

async function deploy() {
    const commands = [...loadCommands().values()].map(command => command.data.toJSON());
    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
    await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID), {
        body: commands,
    });
    console.log(`Registered ${commands.length} slash commands for the guild.`);
}

deploy().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
