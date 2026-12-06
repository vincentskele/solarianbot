const fs = require('fs');
const path = require('path');
const { SlashCommandBuilder } = require('discord.js');

const ATTRIBUTE_ORDER = [
    'Antenna',
    'Eyes',
    'Feet',
    'Hands',
    'Head',
    'Level',
    'Luck',
    'Mouth',
    'Scene',
    'Title',
    'Torso',
];

const formatAttributeCounts = (mints) => {
    const valuesByAttribute = new Map(
        ATTRIBUTE_ORDER.map(attribute => [attribute, new Set()])
    );

    for (const mint of mints) {
        for (const attribute of mint.Attributes || []) {
            const values = valuesByAttribute.get(attribute.trait_type);
            if (values && attribute.value !== undefined && attribute.value !== null) {
                values.add(String(attribute.value));
            }
        }
    }

    return ATTRIBUTE_ORDER
        .map(attribute => `**${attribute.toUpperCase()}** [${valuesByAttribute.get(attribute).size}]`)
        .join('\n');
};

module.exports = {
    aliases: ['listattributes'],
    data: new SlashCommandBuilder()
        .setName('attributes')
        .setDescription('Lists all attribute categories and their counts'),

    execute: async (interactionOrContext) => {
        try {
            const filePath = path.join(__dirname, '../data/merged_mints.json');
            const mints = JSON.parse(fs.readFileSync(filePath, 'utf8'));

            if (!Array.isArray(mints)) {
                throw new TypeError('The mint data is malformed.');
            }

            const attributeMessage = formatAttributeCounts(mints);
            if (interactionOrContext.reply) {
                await interactionOrContext.reply(attributeMessage);
            } else {
                await interactionOrContext.channel.send(attributeMessage);
            }
        } catch (error) {
            console.error('Error loading attribute counts:', error);
            const errorMessage = 'An error occurred while retrieving the attribute list.';
            if (interactionOrContext.reply) {
                await interactionOrContext.reply(errorMessage);
            } else {
                await interactionOrContext.channel.send(errorMessage);
            }
        }
    },

    formatAttributeCounts,
};
