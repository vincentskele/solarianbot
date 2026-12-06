const { SlashCommandBuilder } = require('discord.js');
const { catalog } = require('../lib/collection');
const { graphicCard } = require('../lib/graphics');
const { formatPrice, fetchTopSales } = require('../lib/marketplace');
const { TITLE_POWER } = require('../web/catalog');
const { getTitle } = require('../lib/solarian-titles');

const first = catalog.mintNumberIndex.get(1);
const firstMint = new Date(first.Created);
const project = 'https://www.solarians.click/';
const titles = Object.keys(TITLE_POWER);
const titleCounts = new Map(titles.map(title => [title, 0]));
for (const row of catalog.rows) {
    const title = getTitle(row.Attributes);
    if (titleCounts.has(title)) titleCounts.set(title, titleCounts.get(title) + 1);
}

// Short character descriptions inspired by the titles, separate from the original backstory.
const roleNotes = {
    Commander: 'Coordinates missions and makes the calls when plans change.',
    Spy: 'Gathers intelligence and slips past hostile sensors.',
    Pilot: 'Navigates unfamiliar systems and flies the crew home.',
    Monitor: 'Keeps watch over station systems and incoming signals.',
    Prospector: 'Surveys new terrain and scouts for useful materials.',
    Guard: 'Patrols Solarian installations and protects their crews.',
    'Squad Leader': 'Keeps a small squad organized and ready for its mission.',
    Administrator: 'Manages supplies, records, and day-to-day station operations.',
    Drone: 'Handles the routine maintenance that keeps a station running.',
};

function command(name, description, execute) {
    return { data: new SlashCommandBuilder().setName(name).setDescription(description), execute };
}

function shiftMonths(date, months) {
    const shifted = new Date(date);
    const day = shifted.getUTCDate();
    shifted.setUTCDate(1);
    shifted.setUTCMonth(shifted.getUTCMonth() + months);
    const lastDay = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate();
    shifted.setUTCDate(Math.min(day, lastDay));
    return shifted;
}

function mintAge(now) {
    let months = (now.getUTCFullYear() - firstMint.getUTCFullYear()) * 12 + now.getUTCMonth() - firstMint.getUTCMonth();
    if (shiftMonths(firstMint, months) > now) months--;
    const hours = Math.floor((now - shiftMonths(firstMint, months)) / 3600000);
    return [
        [Math.floor(months / 12), 'year'], [months % 12, 'month'],
        [Math.floor(hours / 24), 'day'], [hours % 24, 'hour'],
    ].map(([number, unit]) => number + ' ' + unit + (number === 1 ? '' : 's')).join(', ');
}

async function card(context, title, lines, options) {
    if (context.deferReply && !context.deferred) await context.deferReply();
    const payload = await graphicCard(title, lines, options);
    return context.deferred ? context.editReply(payload) : context.reply(payload);
}

module.exports = [
    command('solarians', 'Shows milestones from Solarians and RoboDAO', context => card(context, 'Solarians Milestones', [
        'April 2021   ·   Pioneered on-chain generative and animated NFTs on Solana.',
        'July 2021     ·   Migrated early to the Metaplex standard.',
        'Oct 2021      ·   Formed RoboDAO with over 5,000 SOL in initial funding.',
        'May 2022    ·   Released the Quantum Entangler and GIF Generator.',
        'Q3 2024      ·   Launched on-chain voting weighted by title.',
        'Q1 2025      ·   Completed the 3D Solarians collection.',
    ], { url: project + 'roadmap', footer: 'Selected milestones · Solarians Roadmap' })),

    command('mintinfo', 'Shows the first Solarian mint and collection details', context => card(context, 'Solarian Mint', [
        'First mint   ·   7 April 2021 at 13:56 UTC',
        '#1   ·   ' + first.Name,
        '10,000 collection cap   ·   ' + catalog.rows.length.toLocaleString('en-US') + ' catalog records',
        '1,800 robot parts generated from the mint hash',
    ], { url: project, footer: 'Solarian mint metadata and the Solarians FAQ' })),

    command('mintdate', 'Shows the first mint date and time elapsed', context => context.reply(
        'First Solarian mint: <t:' + Math.floor(firstMint.getTime() / 1000) + ':F>' +
        '\nElapsed: **' + mintAge(new Date()) + '**')),

    command('topsales', 'Shows the five highest-priced sales in recent Magic Eden activity', async context => {
        if (context.deferReply) await context.deferReply();
        const reply = payload => context.deferred ? context.editReply(payload) : context.reply(payload);
        try {
            const { scanned, sales } = await fetchTopSales();
            if (!sales.length) return reply('No completed sales were found in recent Magic Eden activity.');
            const lines = sales.map((sale, index) => {
                const row = catalog.mintIndex.get(sale.tokenMint);
                const name = row ? 'Solarian #' + row.MintNumber : sale.tokenMint.slice(0, 8) + '…';
                return (index + 1) + '. ' + name + '   ·   ' + formatPrice(sale.price, 9) + ' SOL';
            });
            return card(context, 'Top Recent Solarian Sales', lines, {
                description: lines.map((line, index) => line + ' · [Transaction](https://solscan.io/tx/' +
                    encodeURIComponent(sales[index].signature) + ')').join('\n'),
                footer: 'Highest prices among ' + scanned.toLocaleString('en-US') + ' sales in the Magic Eden activity feed',
            });
        } catch (error) {
            console.error('Could not retrieve Solarian sales:', error);
            return reply('Magic Eden sales data is unavailable right now.');
        }
    }),

    command('titles', 'Shows all nine Solarian titles', context => card(context, 'Solarian Titles',
        titles.map(title => title + '   ·   ' + titleCounts.get(title).toLocaleString('en-US') +
            ' Solarians   ·   ' + TITLE_POWER[title] + '× Drone voting power'),
        { footer: 'Counts from the collection catalog' })),

    command('solariaprime', 'Shows the Solaria Prime origin story', context => card(context, 'Solaria Prime', [
        'The home world of the Solarians.',
        'A wormhole leaves a crew stranded in an unfamiliar binary system.',
        'With the FTL drive down, the pilot spots a nearby planet.',
        'Piair and Oswy discover a terminal at Solaria Prime Central.',
    ], { url: 'https://solarians-nft.medium.com/solarians-the-making-of-4e00a2c3ceff',
        footer: 'Based on the original Solarians backstory' })),

    ...titles.map(title => {
        const name = title.toLowerCase().replaceAll(' ', '');
        const titleCommand = command(name, 'Shows the ' + title + ' title and its role', context =>
            card(context, title, [
                roleNotes[title],
                titleCounts.get(title).toLocaleString('en-US') + ' Solarians in the catalog',
                TITLE_POWER[title] + '× Drone voting power',
            ], { footer: 'Role description inspired by the title' }));
        if (title === 'Squad Leader') titleCommand.aliases = ['squad-leader', 'squad leader'];
        return titleCommand;
    }),
];
