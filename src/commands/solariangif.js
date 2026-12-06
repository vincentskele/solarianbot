const { imageFor } = require('../lib/collection');
const { mintCommand, select } = require('./solarian');

module.exports = {
    prefixPattern: /^solarian(\d+)gif$/i,
    data: mintCommand('solariangif', 'Posts the GIF for a Solarian mint number'),
    execute: context => select(context, row => {
        const image = imageFor(row);
        return context.reply(image ? { files: [image] } : 'No GIF is available for that Solarian.');
    }),
};
