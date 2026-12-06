const {
    SlashCommandBuilder, EmbedBuilder, escapeMarkdown,
} = require('discord.js');
const { imageFor, readHolders, traits, uniqueTokens } = require('../lib/collection');
const { formatTrait, getAutocompleteChoices, resolveTrait } = require('../lib/trait-catalog');
const { renderGrid } = require('../lib/graphics');
const { paginate } = require('../lib/paginate');

// Keep the gallery dense enough to feel like a collection wall while leaving
// headroom under Discord's attachment and embed limits.
const PAGE_SIZE = 96;
const GALLERY_COLUMNS = 12;
const WALLET = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function showCollection(context, { target, filter, wallet }) {
    const resolved = resolveTrait(filter, traits);
    if (resolved.error) return context.reply('Choose a known attribute or use the format Type: value.');
    if (context.deferReply) await context.deferReply();
    const reply = payload => context.deferred ? context.editReply(payload) : context.reply(payload);
    let holders;
    try {
        holders = await readHolders();
    } catch (error) {
        console.error('Could not read showcase holdings:', error);
        return reply('Robo Check holdings are unavailable right now.');
    }

    const matching = holders.filter(holder => wallet
        ? [holder.walletAddress, holder.primaryWalletAddress, ...(holder.wallets || [])
            .map(entry => entry?.walletAddress || entry)].includes(wallet)
        : String(holder.discordId) === target.id);
    const trait = resolved.trait;
    const tokens = uniqueTokens(matching).filter(token => !trait || token.attributes.some(attribute =>
        attribute.trait_type === trait.type && String(attribute.value).trim() === trait.value));
    if (!matching.length) return reply('No Solarians were found for this account in Robo Check.');
    if (!tokens.length) return reply(trait
        ? 'This collection has no Solarians with ' + formatTrait(trait) + '.'
        : 'No Solarians were found for this account in Robo Check.');

    tokens.sort((a, b) => (a.row?.MintNumber ?? Infinity) - (b.row?.MintNumber ?? Infinity));
    const pages = Math.ceil(tokens.length / PAGE_SIZE);
    return paginate(context, pages, async current => {
        const pageTokens = tokens.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
        const title = wallet ? 'Solarian wallet' : 'Solarians of ' + (target.displayName || target.username || target.id);
        const mintNumbers = pageTokens.map(token => token.row ? '#' + token.row.MintNumber : 'Unknown mint');
        const embed = new EmbedBuilder().setColor(0xe0aa3e).setTitle(title)
            .setDescription(tokens.length + ' Solarians' + (trait ? ' · ' + escapeMarkdown(formatTrait(trait)) : '') +
                '\n' + mintNumbers.join(' · '))
            .setFooter({ text: 'Page ' + (current + 1) + ' of ' + pages + ' · Robo Check' });
        try {
            const attachment = await renderGrid(pageTokens.map(token => imageFor(token.row)), {
                columns: GALLERY_COLUMNS,
                tileSize: 104,
                gap: 3,
                padding: 14,
                frame: 3,
            });
            embed.setImage('attachment://solarians.png');
            return { embeds: [embed], files: [{ attachment, name: 'solarians.png' }] };
        } catch (error) {
            console.error('Could not render Solarian grid:', error.message);
            return { embeds: [embed] };
        }
    });
}

module.exports = [
    {
        aliases: ['wallet', 'my-solarian'],
        prefixPattern: /^mysolarians\((.+)\)$/i,
        data: new SlashCommandBuilder().setName('mysolarians').setDescription('Shows your Solarians in a grid')
            .addStringOption(option => option.setName('attribute').setDescription('Optional title or trait').setAutocomplete(true))
            .addStringOption(option => option.setName('wallet').setDescription('Optional wallet address')),
        autocomplete: interaction => interaction.respond(getAutocompleteChoices(interaction.options.getFocused(), traits)),
        execute(context) {
            const input = context.args?.join(' ');
            const wallet = context.options ? context.options.getString('wallet') : WALLET.test(input || '') ? input : null;
            const filter = context.options ? context.options.getString('attribute') : wallet ? null : input;
            return showCollection(context, { target: context.user || context.author, filter, wallet });
        },
    },
    {
        data: new SlashCommandBuilder().setName('solariansof')
            .setDescription('Shows a Discord member’s Solarian collection')
            .addUserOption(option => option.setName('person').setDescription('Discord member').setRequired(true)),
        async execute(context) {
            let target = context.options?.getUser('person');
            if (!target) {
                const id = context.args?.[0]?.match(/^(?:<@!?)?(\d{17,20})>?$/)?.[1];
                if (!id) return context.reply('Mention a Discord member or use /solariansof to pick a person.');
                target = await context.guild?.members.fetch(id).catch(() => null) || { id };
            }
            return showCollection(context, { target });
        },
    },
];
