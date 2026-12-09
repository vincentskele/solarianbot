const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { imageFor, readHolders, uniqueTokens } = require('../lib/collection');
const { paginate } = require('../lib/paginate');

const WALLET = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

module.exports = {
    data: new SlashCommandBuilder()
        .setName('wallet')
        .setDescription('Browse the Solarians in a wallet, one animated GIF at a time')
        .addStringOption(option => option.setName('wallet')
            .setDescription('Wallet address (defaults to your linked wallet)')),

    async execute(context) {
        const wallet = context.options?.getString('wallet') || context.args?.[0] || null;
        if (wallet && !WALLET.test(wallet)) return context.reply('Enter a valid Solana wallet address.');

        if (context.deferReply) await context.deferReply();
        const reply = payload => context.deferred ? context.editReply(payload) : context.reply(payload);
        let holders;
        try {
            holders = await readHolders();
        } catch (error) {
            console.error('Could not read wallet holdings:', error);
            return reply('Robo Check holdings are unavailable right now.');
        }

        const userId = String(context.user?.id || context.author?.id);
        const matches = holders.filter(holder => wallet
            ? [holder.walletAddress, holder.primaryWalletAddress, ...(holder.wallets || [])
                .map(entry => entry?.walletAddress || entry)].includes(wallet)
            : String(holder.discordId) === userId);
        if (!matches.length) return reply(wallet
            ? 'No Solarians were found for that wallet in Robo Check.'
            : 'No linked wallet was found. Link one in Robo Check or provide a wallet address.');

        const tokens = uniqueTokens(matches);
        if (!tokens.length) return reply('No Solarians were found for this wallet.');
        const solarians = tokens.map(({ row }) => ({ row, image: imageFor(row) }))
            .filter(({ image }) => image)
            .sort((a, b) => Number(a.row.MintNumber) - Number(b.row.MintNumber));
        if (!solarians.length) return reply('No GIFs are available for these Solarians.');

        return paginate(context, solarians.length, index => {
            const { row, image } = solarians[index];
            const embed = new EmbedBuilder()
                .setColor(0xe69349)
                .setTitle(row.Name || `Solarian #${row.MintNumber}`)
                .setDescription(`📦 **Solarians owned:** ${tokens.length}`)
                .addFields({ name: 'Mint #', value: String(row.MintNumber), inline: true })
                .setFooter({ text: `Solarian ${index + 1} of ${solarians.length}` })
                .setImage('attachment://solarian.gif');
            return { embeds: [embed], files: [{ attachment: image, name: 'solarian.gif' }] };
        }, { time: 600000 });
    },
};
