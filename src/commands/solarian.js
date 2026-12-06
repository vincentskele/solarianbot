const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { catalog, imageFor } = require('../lib/collection');

function mintCommand(name, description) {
    return new SlashCommandBuilder().setName(name).setDescription(description)
        .addIntegerOption(option => option.setName('mint_number')
            .setDescription('Solarian mint number').setMinValue(1).setRequired(true));
}

function lookup(context) {
    const number = context.options ? context.options.getInteger('mint_number') : Number(context.args?.[0]);
    return catalog.mintNumberIndex.get(number);
}

function sendDetails(context, row) {
    const image = imageFor(row);
    const embed = new EmbedBuilder().setColor(0xe0aa3e)
        .setAuthor({ name: 'Solarian #' + row.MintNumber }).setTitle(row.Name)
        .addFields(row.Attributes.filter(({ trait_type }) => trait_type !== 'Mint #')
            .map(({ trait_type, value }) => ({ name: trait_type, value: String(value), inline: true })));
    if (image) embed.setThumbnail('attachment://solarian.gif');
    return context.reply({ embeds: [embed], files: image ? [{ attachment: image, name: 'solarian.gif' }] : [] });
}

function select(context, onFound) {
    const row = lookup(context);
    if (!row) return context.reply('Enter a valid Solarian mint number.');
    return onFound(row);
}

module.exports = {
    prefixPattern: /^solarian(\d+)$/i,
    aliases: ['view'],
    data: mintCommand('solarian', 'Shows the Solarian with the given mint number'),
    execute: context => select(context, row => sendDetails(context, row)),
    sendDetails,
    mintCommand,
    select,
};
