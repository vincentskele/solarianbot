const { SlashCommandBuilder } = require('discord.js');
const { imageFor, readHolders, traits, uniqueTokens } = require('../lib/collection');
const { formatTrait, getAutocompleteChoices, resolveTrait } = require('../lib/trait-catalog');
const { renderGifGrid, renderProfileGrid } = require('../lib/graphics');
const { paginate } = require('../lib/paginate');
const { fetchVoltProfile } = require('../lib/volt-profile');

const GALLERY_COLUMNS = 12;
const PAGE_SIZE = GALLERY_COLUMNS * 8;
const GIFS_PER_FALLBACK_PAGE = 10;
const WALLET = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function showCollection(context, { target, filter, wallet, profile = false }) {
    const resolved = resolveTrait(filter, traits);
    if (resolved.error) return context.reply('Choose a known attribute or use the format Type: value.');
    if (context.deferReply) await context.deferReply();
    const reply = payload => context.deferred ? context.editReply(payload) : context.reply(payload);
    let holders;
    try {
        holders = profile ? [await fetchVoltProfile(target.id)] : await readHolders();
    } catch (error) {
        console.error('Could not read showcase holdings:', error.message);
        return reply(profile
            ? 'This Volt profile is unavailable right now.'
            : 'Robo Check holdings are unavailable right now.');
    }

    const matching = profile ? holders : holders.filter(holder => wallet
        ? [holder.walletAddress, holder.primaryWalletAddress, ...(holder.wallets || [])
            .map(entry => entry?.walletAddress || entry)].includes(wallet)
        : String(holder.discordId) === target.id);
    const trait = resolved.trait;
    const tokens = uniqueTokens(matching).filter(token => !trait || token.attributes.some(attribute =>
        attribute.trait_type === trait.type && String(attribute.value).trim() === trait.value));
    if (!matching.length) return reply('No Solarians were found for this account in Robo Check.');
    if (!tokens.length) return reply(trait
        ? 'This collection has no Solarians with ' + formatTrait(trait) + '.'
        : profile
            ? 'No Solarians were found on this Volt profile.'
            : 'No Solarians were found for this account in Robo Check.');

    if (!profile) tokens.sort((a, b) => (a.row?.MintNumber ?? Infinity) - (b.row?.MintNumber ?? Infinity));
    const images = tokens.flatMap(({ row }) => {
        const attachment = imageFor(row);
        return attachment ? [{ attachment, name: 'solarian-' + row.MintNumber + '.gif' }] : [];
    });
    if (!images.length) return reply('No GIFs are available for these Solarians.');

    if (profile) {
        let attachment;
        try {
            attachment = await renderProfileGrid(images.map(image => image.attachment));
        } catch (error) {
            console.error('Could not render Solarian profile PNG:', error.message);
            return reply('I couldn’t create the PNG grid for this Volt profile.');
        }
        return reply({ files: [{ attachment, name: 'solarian-grid.png' }] });
    }

    async function renderPage(current) {
        const start = current * PAGE_SIZE;
        const paths = images.slice(start, start + PAGE_SIZE).map(image => image.attachment);
        const attachment = await renderGifGrid(paths, GALLERY_COLUMNS);
        return { files: [{ attachment, name: 'solarians.gif' }] };
    }

    let firstPage;
    try {
        firstPage = await renderPage(0);
    } catch (error) {
        // execFile includes its full argument list in the message on failure.
        console.error('Could not render Solarian grid:', error.code || error.signal || error.name,
            String(error.stderr ?? '').trim().slice(-1000));
        return paginate(context, Math.ceil(images.length / GIFS_PER_FALLBACK_PAGE), current => {
            const start = current * GIFS_PER_FALLBACK_PAGE;
            return { files: images.slice(start, start + GIFS_PER_FALLBACK_PAGE) };
        });
    }

    return paginate(context, Math.ceil(images.length / PAGE_SIZE),
        current => current === 0 ? firstPage : renderPage(current));
}

module.exports = [
    {
        data: new SlashCommandBuilder().setName('solarians').setDescription('Downloads a grid of your Solarians'),
        execute: context => showCollection(context, { target: context.user || context.author, profile: true }),
    },
    {
        aliases: ['wallet', 'my-solarian'],
        prefixPattern: /^mysolarians\((.+)\)$/i,
        data: new SlashCommandBuilder().setName('mysolarians').setDescription('Shows your Solarians in an animated GIF grid')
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
            .setDescription('Downloads a grid of a Discord member’s Solarians')
            .addUserOption(option => option.setName('person').setDescription('Discord member').setRequired(true)),
        async execute(context) {
            let target = context.options?.getUser('person');
            if (!target) {
                const id = context.args?.[0]?.match(/^(?:<@!?)?(\d{17,20})>?$/)?.[1];
                if (!id) return context.reply('Mention a Discord member or use /solariansof to pick a person.');
                target = await context.guild?.members.fetch(id).catch(() => null) || { id };
            }
            return showCollection(context, { target, profile: true });
        },
    },
];
