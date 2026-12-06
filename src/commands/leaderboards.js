const { SlashCommandBuilder, escapeMarkdown } = require('discord.js');
const { readHolders, traits, uniqueTokens } = require('../lib/collection');
const { TITLE_POWER } = require('../web/catalog');
const { formatTrait, getAutocompleteChoices, resolveTrait } = require('../lib/trait-catalog');
const { graphicCard } = require('../lib/graphics');
const { paginate } = require('../lib/paginate');

const PAGE_SIZE = 10;
const traitKey = (type, value) => type.toLowerCase() + ':' + String(value).trim().toLowerCase();

async function accounts() {
    const records = new Map();
    for (const holder of await readHolders()) {
        const id = String(holder.discordId || '');
        if (!/^\d{17,20}$/.test(id)) continue;
        if (!records.has(id)) records.set(id, []);
        records.get(id).push(holder);
    }
    return [...records].map(([id, holders]) => {
        const tokens = uniqueTokens(holders);
        const counts = new Map();
        for (const token of tokens) {
            const keys = new Set(token.attributes.filter(attribute => attribute?.trait_type)
                .map(attribute => traitKey(attribute.trait_type, attribute.value)));
            for (const key of keys) counts.set(key, (counts.get(key) || 0) + 1);
        }
        return { id, count: tokens.length, counts };
    });
}

function ranking(holders, getCount) {
    return holders.map(holder => ({ ...holder, count: getCount(holder) || 0 }))
        .filter(holder => holder.count > 0)
        .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

async function displayName(guild, id) {
    const member = guild?.members.cache.get(id) || await guild?.members.fetch(id).catch(() => null);
    return member?.displayName?.replace(/\s+/g, ' ').slice(0, 26) || id;
}

function holderPages(title, holders, guild, countLabel = count => count.toLocaleString('en-US')) {
    return {
        length: holders.length,
        async build(index) {
            const offset = index * PAGE_SIZE;
            const rows = holders.slice(offset, offset + PAGE_SIZE);
            const lines = await Promise.all(rows.map(async (holder, i) =>
                (offset + i + 1) + '. ' + await displayName(guild, holder.id) + '  /  ' + countLabel(holder.count)));
            return graphicCard(title, lines, {
                description: rows.map((holder, i) => (offset + i + 1) + '. <@' + holder.id + '> · ' +
                    countLabel(holder.count)).join('\n'),
                footer: 'Robo Check linked accounts · Page ' + (index + 1) + ' of ' + Math.ceil(holders.length / PAGE_SIZE),
            });
        },
    };
}

function traitPages(holders, _trait, guild) {
    const leaders = traits.flatMap(trait => {
        const key = traitKey(trait.type, trait.value);
        const ranked = ranking(holders, holder => holder.counts.get(key));
        if (!ranked.length) return [];
        const [winner] = ranked;
        return [{ trait, winner, tied: ranked.filter(holder => holder.count === winner.count).length - 1 }];
    });
    return {
        length: leaders.length,
        async build(index) {
            const rows = leaders.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE);
            const names = new Map(await Promise.all([...new Set(rows.map(row => row.winner.id))]
                .map(async id => [id, await displayName(guild, id)])));
            return graphicCard('Attribute Leaders', rows.map(({ trait, winner, tied }) =>
                formatTrait(trait) + ' / ' + names.get(winner.id) + ' / ' + winner.count + (tied ? ' (tie)' : '')), {
                description: rows.map(({ trait, winner, tied }) => '**' + escapeMarkdown(formatTrait(trait)) +
                    '** · <@' + winner.id + '> · ' + winner.count + (tied ? ' (+' + tied + ' tied)' : '')).join('\n'),
                footer: 'Robo Check linked accounts · Page ' + (index + 1) + ' of ' + Math.ceil(leaders.length / PAGE_SIZE),
            });
        },
    };
}

function command(name, description, makePages) {
    return {
        data: new SlashCommandBuilder().setName(name).setDescription(description),
        async execute(context) {
            let trait;
            if (name === 'leaderboard') {
                const input = context.options ? context.options.getString('attribute') : context.args?.join(' ');
                trait = resolveTrait(input, traits).trait;
                if (!trait) return context.reply('Choose a known attribute or use the format Type: value.');
            }
            if (context.deferReply) await context.deferReply();
            const reply = payload => context.deferred ? context.editReply(payload) : context.reply(payload);
            let holders;
            try {
                holders = await accounts();
            } catch (error) {
                console.error('Could not load leaderboard holdings:', error);
                return reply('Robo Check holdings are unavailable right now.');
            }
            const { length, build } = makePages(holders, trait, context.guild);
            if (!length) return reply(name === 'prime' ? 'No linked account holds all nine titles.' : 'No matching linked holdings were found.');
            return paginate(context, Math.ceil(length / PAGE_SIZE), build);
        },
    };
}

const attribute = command('leaderboard', 'Ranks holders of a specific Solarian title or trait',
    (holders, trait, guild) => holderPages('Top Holders · ' + formatTrait(trait),
        ranking(holders, holder => holder.counts.get(traitKey(trait.type, trait.value))), guild));
attribute.data.addStringOption(option => option.setName('attribute').setDescription('Solarian title or trait')
    .setAutocomplete(true).setRequired(true));
attribute.autocomplete = interaction => interaction.respond(getAutocompleteChoices(interaction.options.getFocused(), traits));
attribute.prefixPattern = /^leaderboard\((.+)\)$/i;

module.exports = [
    command('leaderboardholders', 'Ranks linked holders by total Solarians',
        (holders, _trait, guild) => holderPages('Top Solarian Holders', ranking(holders, holder => holder.count), guild)),
    command('leaderboardattributes', 'Shows the holder with the most copies of each attribute', traitPages),
    attribute,
    command('prime', 'Shows members who own all nine Solarian titles',
        (holders, _trait, guild) => holderPages('Prime Collectors', ranking(holders, holder =>
            Object.keys(TITLE_POWER).every(title => holder.counts.has(traitKey('Title', title))) ? 9 : 0),
        guild, count => count + '/9 titles')),
];
