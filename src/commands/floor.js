const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    SlashCommandBuilder,
} = require('discord.js');
const {
    formatTrait,
    getAutocompleteChoices,
    loadTraitCatalog,
    resolveTrait,
} = require('../lib/trait-catalog');
const { fetchLowestListing, formatPrice, getListingUrl, MarketplaceError } = require('../lib/marketplace');

const traitCatalog = loadTraitCatalog();

const getAttribute = (listing, traitType) => listing.token?.attributes?.find(attribute =>
    attribute.trait_type?.toLowerCase() === traitType.toLowerCase()
)?.value;

const marketplaceName = (source) => ({
    M2: 'Magic Eden',
    TComp: 'Tensor',
    TSWAP: 'TensorSwap',
}[source] || source || 'Aggregated listing');

const buildListingResponse = (listing, trait) => {
    const token = listing.token || {};
    const mint = listing.tokenMint || token.mintAddress;
    const mintNumber = getAttribute(listing, 'Mint #') || 'Unknown';
    const title = getAttribute(listing, 'Title') || 'Unknown';
    const rank = getAttribute(listing, 'Ranking #') || 'Unknown';
    const listingUrl = getListingUrl(mint);
    const filterDescription = trait
        ? `Lowest active listing with **${formatTrait(trait)}**`
        : 'Lowest active listing across the Solarians collection';

    const embed = new EmbedBuilder()
        .setColor(0xE0AA3E)
        .setAuthor({ name: 'Solarian Floor' })
        .setTitle(token.name || `Solarian #${mintNumber}`)
        .setURL(listingUrl)
        .setDescription(`${filterDescription}\n\n## ◎ ${formatPrice(listing.price)} SOL`)
        .addFields(
            { name: '⭐ Title', value: String(title), inline: false },
            { name: 'Mint #', value: String(mintNumber), inline: true },
            { name: 'Rank', value: String(rank), inline: true },
            { name: 'Marketplace', value: marketplaceName(token.listingSource || listing.listingSource), inline: true }
        )
        .setFooter({ text: 'Live aggregated listing via Magic Eden' })
        .setTimestamp();

    const image = token.image || listing.extra?.img;
    if (image) embed.setImage(image);

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setLabel('View listing')
            .setStyle(ButtonStyle.Link)
            .setURL(listingUrl)
    );

    return { embeds: [embed], components: [row] };
};

const reply = (context, payload) => context.deferred
    ? context.editReply(payload)
    : context.reply(payload);

module.exports = {
    data: new SlashCommandBuilder()
        .setName('floor')
        .setDescription('Shows the lowest-priced Solarian currently for sale')
        .addStringOption(option =>
            option
                .setName('trait')
                .setDescription('Optional title or trait; start typing to search the organized list')
                .setRequired(false)
                .setAutocomplete(true)
        ),

    async autocomplete(interaction) {
        const focusedValue = interaction.options.getFocused() || '';
        await interaction.respond(getAutocompleteChoices(focusedValue, traitCatalog));
    },

    async execute(context) {
        const isInteraction = context.isChatInputCommand?.() === true;
        const rawTrait = isInteraction
            ? context.options.getString('trait')
            : context.args?.join(' ');
        const resolved = resolveTrait(rawTrait, traitCatalog);

        if (resolved.error === 'ambiguous') {
            const examples = resolved.matches.slice(0, 5).map(formatTrait).join(', ');
            return reply(context, `⚠️ That trait name exists in multiple categories (${examples}). Choose an autocomplete result or use \`Type: value\`.`);
        }

        if (resolved.error) {
            return reply(context, '⚠️ I could not find that trait. Start typing in the **trait** field and choose an autocomplete result.');
        }

        try {
            if (isInteraction) await context.deferReply();

            const listing = await fetchLowestListing(resolved.trait);
            if (!listing) {
                const filter = resolved.trait ? ` with **${formatTrait(resolved.trait)}**` : '';
                return reply(context, `📦 There are no active Solarian listings${filter} right now.`);
            }

            return reply(context, buildListingResponse(listing, resolved.trait));
        } catch (error) {
            console.error('Error executing floor command:', error);
            const message = error instanceof MarketplaceError && error.status === 429
                ? '⚠️ The marketplace is rate-limiting requests. Please try again in a moment.'
                : '⚠️ I could not retrieve live Solarian listings right now. Please try again shortly.';
            return reply(context, message);
        }
    },

    _test: { buildListingResponse, formatPrice, marketplaceName, traitCatalog },
};
