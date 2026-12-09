const { EmbedBuilder, SlashCommandBuilder } = require('discord.js');
const { loadCommands } = require('../lib/commands');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('commands')
        .setDescription('Lists all available bot commands'),

    execute(context) {
        const commands = [...loadCommands().values()]
            .sort((a, b) => a.data.name.localeCompare(b.data.name));
        const lines = commands.map(command =>
            `**/${command.data.name}** — ${command.data.description}`);
        const embed = new EmbedBuilder()
            .setColor(0xe0aa3e)
            .setTitle(`Bot Commands (${commands.length})`)
            .setDescription(lines.join('\n'))
            .setFooter({ text: 'You can also use these commands with the ! prefix.' });

        return context.reply({ embeds: [embed] });
    },
};
