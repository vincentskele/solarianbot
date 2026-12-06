const { Client, GatewayIntentBits } = require('discord.js');
const dotenv = require('dotenv');
const { loadCommands, resolvePrefix } = require('./lib/commands');

// Load environment variables from .env file
dotenv.config();

const prefixes = [...new Set([process.env.PREFIX, '!'].filter(Boolean))];

// Initialize Discord bot client
const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

client.commands = loadCommands();

// Event: Bot ready
client.once('ready', () => {
    console.log(`${client.user.tag} is online!`);
});

// Event: Slash Command Interaction
client.on('interactionCreate', async (interaction) => {
    if (interaction.isAutocomplete()) {
        // Find the command
        const command = client.commands.get(interaction.commandName);
        if (!command || !command.autocomplete) return;

        try {
            await command.autocomplete(interaction);
        } catch (error) {
            console.error('Autocomplete error:', error);
        }
        return;
    }

    if (!interaction.isCommand()) return;

    const command = client.commands.get(interaction.commandName);

    if (!command) return;

    try {
        await command.execute(interaction);
    } catch (error) {
        console.error(`Error executing command: ${interaction.commandName}`, error);
        const content = 'There was an error while executing this command!';
        if (interaction.deferred && !interaction.replied) await interaction.editReply({ content });
        else if (interaction.replied) await interaction.followUp({ content, ephemeral: true });
        else await interaction.reply({ content, ephemeral: true });
    }
});


// Event: Message-based Commands
client.on('messageCreate', async (message) => {
    if (message.author.bot) return;
    const prefix = prefixes.find(value => message.content.startsWith(value));
    if (!prefix) return;
    const match = resolvePrefix(client.commands, message.content.slice(prefix.length));
    if (!match) return;
    const { command, args } = match;

    try {
        await command.execute({
            reply: (content) => message.channel.send(content),
            channel: message.channel,
            author: message.author,
            guild: message.guild,
            args,
        });
    } catch (error) {
        console.error(`Error executing command: ${command.data.name}`, error);
        message.channel.send('There was an error while executing that command!');
    }
});

if (require.main === module) require('./web/server').startWebServer();

// Log in to Discord with the bot token
client.login(process.env.DISCORD_TOKEN);
