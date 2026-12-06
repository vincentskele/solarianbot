const { EmbedBuilder, SlashCommandBuilder, escapeMarkdown } = require('discord.js');
const fs = require('node:fs/promises');
const path = require('node:path');
const marketplace = require('../lib/marketplace');
const { getTitle, normalizeTitle } = require('../lib/solarian-titles');
const mints = require('../data/merged_mints.json');

const roboCheckData = path.resolve(__dirname, '../../../robo-check/src/data');
const titlesByMint = new Map();

for (const { Mint, Entangled, Attributes } of mints) {
    const title = getTitle(Attributes);
    if (!title) continue;
    if (Mint) titlesByMint.set(Mint, title);
    if (Entangled) titlesByMint.set(Entangled, title);
}

const titles = [...new Set(titlesByMint.values())].sort((a, b) => a.localeCompare(b));
const knownTitleKeys = new Set(titles.map(normalizeTitle));

async function readRoboCheckList(filename) {
    const entries = JSON.parse(await fs.readFile(path.join(roboCheckData, filename), 'utf8'));
    if (!Array.isArray(entries)) throw new Error(`Expected an array in ${filename}`);
    return entries;
}

async function getOwnedTokens(discordId) {
    const holders = await readRoboCheckList('holders.json');
    const records = holders.filter(holder => String(holder?.discordId) === discordId);
    if (records.length) {
        if (records.some(holder => !Array.isArray(holder.tokens))) {
            throw new Error('Robo Check holder record has no token list');
        }
        return records.flatMap(holder => holder.tokens);
    }

    // Robo Check omits verified accounts with zero Solarians from holders.json.
    const verified = await readRoboCheckList('verified.json');
    const isLinked = verified.some(entry => String(entry?.discordId) === discordId
        && entry.walletAddress && entry.verified !== false && entry.linked !== false && !entry.unlinkedAt);
    return isLinked ? [] : null;
}

async function getTitleListing(title) {
    const listing = await marketplace.fetchLowestListing({ type: 'Title', value: title });
    if (!listing) return { title, value: 'No active listing' };

    const mint = listing.tokenMint || listing.token?.mintAddress;
    const price = listing.price;
    const listedTitle = getTitle(listing.token?.attributes) || titlesByMint.get(mint);
    if (!mint || !Number.isFinite(price) || price < 0 ||
        (listedTitle && normalizeTitle(listedTitle) !== normalizeTitle(title))) {
        throw new Error(`Unexpected marketplace result for ${title}`);
    }

    const name = escapeMarkdown(listing.token?.name || 'View Solarian');
    return {
        title,
        price,
        value: `**${marketplace.formatPrice(price, 9)} SOL** · [${name}](${marketplace.getListingUrl(mint)})`,
    };
}

module.exports = {
    aliases: ['my-titles'],
    data: new SlashCommandBuilder()
        .setName('missingtitles')
        .setDescription('Shows your unique Solarian titles and the cheapest listing for each missing title'),

    async execute(context) {
        const isSlashCommand = context.isChatInputCommand?.() === true;
        if (isSlashCommand) await context.deferReply();
        const reply = payload => isSlashCommand ? context.editReply(payload) : context.reply(payload);

        let tokens;
        try {
            tokens = await getOwnedTokens(context.user?.id ?? context.author?.id);
        } catch (error) {
            console.error('Error reading Robo Check holdings for my-titles:', error);
            return reply('⚠️ Robo Check holdings data is unavailable right now.');
        }
        if (!tokens) return reply('⚠️ No linked wallet found. Link your wallet in Robo Check to see your titles.');

        const ownedKeys = new Set();
        let unknownTitles = 0;
        for (const token of tokens) {
            const holderTitle = normalizeTitle(getTitle(token?.metadata?.attributes));
            const title = knownTitleKeys.has(holderTitle) ? holderTitle : normalizeTitle(titlesByMint.get(token?.mint));
            if (title) ownedKeys.add(title);
            else unknownTitles++;
        }

        const owned = titles.filter(title => ownedKeys.has(normalizeTitle(title)));
        const missing = titles.filter(title => !ownedKeys.has(normalizeTitle(title)));
        const embed = new EmbedBuilder()
            .setColor(0xE0AA3E)
            .setTitle('Your Solarian Titles')
            .addFields({ name: `⭐ Titles you own (${owned.length}/${titles.length})`, value: owned.join(' · ') || 'None found' })
            .setFooter({ text: 'Holdings from Robo Check · Live listings via Magic Eden' });

        if (missing.length === 0) {
            embed.addFields({ name: 'Collection complete', value: 'You own all Solarian titles.' });
        } else {
            const results = await Promise.allSettled(missing.map(getTitleListing));
            const listings = results.map((result, index) => {
                if (result.status === 'fulfilled') return result.value;
                console.error(`Error looking up ${missing[index]} for my-titles:`, result.reason);
                return { title: missing[index], value: 'Listing lookup unavailable' };
            });
            listings.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity) || a.title.localeCompare(b.title));

            const heading = unknownTitles ? 'Cheapest listings for unconfirmed titles' : 'Cheapest listings for missing titles';
            const summary = unknownTitles
                ? `Could not identify the title on ${unknownTitles} of your Solarians. You may already own some titles below.`
                : `One listing per title. Showing ${missing.length} missing out of ${titles.length}.`;
            embed.addFields({ name: heading, value: summary });
            embed.addFields(listings.map(({ title, value }) => ({ name: title, value })));
        }

        return reply({ embeds: [embed] });
    },
};
