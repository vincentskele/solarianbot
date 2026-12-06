const { EmbedBuilder, SlashCommandBuilder, escapeMarkdown } = require('discord.js');
const { catalog, traits } = require('../lib/collection');
const { formatTrait, getAutocompleteChoices, resolveTrait } = require('../lib/trait-catalog');
const marketplace = require('../lib/marketplace');

function listingsCommand(name, description, required) {
    return {
        data: new SlashCommandBuilder().setName(name).setDescription(description)
            .addStringOption(option => option.setName('trait').setDescription('Solarian title or trait')
                .setRequired(required).setAutocomplete(true)),
        prefixPattern: required ? /^cheapest\((.+)\)$/i : undefined,
        autocomplete: interaction => interaction.respond(getAutocompleteChoices(interaction.options.getFocused(), traits)),
        async execute(context) {
            const input = context.options ? context.options.getString('trait') : context.args?.join(' ');
            const { trait, error } = resolveTrait(input, traits);
            if (required && !input?.trim()) return context.reply('Choose an attribute to find its cheapest listings.');
            if (error) return context.reply('Choose a known attribute or use the format Type: value.');
            if (context.deferReply) await context.deferReply();
            const reply = payload => context.deferred ? context.editReply(payload) : context.reply(payload);
            try {
                const listings = await marketplace.fetchListings(trait, 10);
                const entries = listings.filter(listing =>
                    (listing.tokenMint || listing.token?.mintAddress) && Number.isFinite(listing.price))
                    .sort((a, b) => a.price - b.price).slice(0, 10);
                if (!entries.length) return reply('No active Solarian listings found' +
                    (trait ? ' with ' + formatTrait(trait) : '') + '.');

                const lines = entries.map((listing, index) => {
                    const mint = listing.tokenMint || listing.token.mintAddress;
                    const row = catalog.mintIndex.get(mint);
                    const attributes = listing.token?.attributes || [];
                    const title = attributes.find(item => item.trait_type === 'Title')?.value ||
                        row?.Attributes.find(item => item.trait_type === 'Title')?.value || 'Unknown title';
                    const name = row ? 'Solarian #' + row.MintNumber : listing.token?.name || 'View Solarian';
                    return (index + 1) + '. [' + escapeMarkdown(name.slice(0, 80)) + '](' +
                        marketplace.getListingUrl(mint) + ') · ' + escapeMarkdown(title) +
                        ' · **' + marketplace.formatPrice(listing.price, 9) + ' SOL**';
                });
                return reply({
                    embeds: [new EmbedBuilder().setColor(0xe0aa3e)
                        .setTitle(trait ? 'Cheapest · ' + formatTrait(trait) : 'Solarian Floor')
                        .setDescription(lines.join('\n')).setFooter({ text: 'Live listings via Magic Eden' })],
                    allowedMentions: { parse: [] },
                });
            } catch (error) {
                console.error('Could not read Solarian listings:', error);
                return reply(error.status === 429 ? 'The marketplace is rate-limiting requests. Try again shortly.'
                    : 'Live Solarian listings are unavailable right now.');
            }
        },
    };
}

module.exports = [
    listingsCommand('floor', 'Shows the ten cheapest active Solarian listings', false),
    listingsCommand('cheapest', 'Shows the ten cheapest listings with a title or trait', true),
];
