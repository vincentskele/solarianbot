const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

async function paginate(context, pages, buildPage, { time = 300000 } = {}) {
    let current = 0;
    let busy = false;
    let expired = false;
    const buttons = () => pages === 1 || expired ? [] : [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('previous').setLabel('Previous').setStyle(ButtonStyle.Secondary)
            .setDisabled(current === 0),
        new ButtonBuilder().setCustomId('next').setLabel('Next').setStyle(ButtonStyle.Secondary)
            .setDisabled(current + 1 === pages),
    )];
    const payload = async () => ({ ...await buildPage(current), attachments: [], components: buttons() });
    const firstPage = await payload();
    const message = context.deferred ? await context.editReply(firstPage) : await context.reply(firstPage);
    if (pages === 1 || !message?.createMessageComponentCollector) return;

    const collector = message.createMessageComponentCollector({
        filter: button => button.user.id === (context.user || context.author).id &&
            ['next', 'previous'].includes(button.customId),
        time,
    });
    collector.on('collect', async button => {
        try {
            await button.deferUpdate();
            if (busy || expired) return;
            const next = current + (button.customId === 'next' ? 1 : -1);
            if (next < 0 || next >= pages) return;
            busy = true;
            const previous = current;
            current = next;
            try {
                await message.edit(await payload());
            } catch (error) {
                current = previous;
                throw error;
            } finally {
                busy = false;
            }
        } catch (error) {
            console.error('Could not update Solarian page:', error);
        }
    });
    collector.on('end', () => {
        expired = true;
        message.edit({ components: [] }).catch(() => {});
    });
}

module.exports = { paginate };
