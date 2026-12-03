const fs = require('fs');
const path = require('path');

const TRAIT_TYPE_ORDER = [
    'Title',
    'Antenna',
    'Eyes',
    'Head',
    'Mouth',
    'Torso',
    'Hands',
    'Feet',
    'Scene',
];

const DEFAULT_DATA_PATH = path.join(__dirname, '../data/merged_mints.json');
const VALUE_SEPARATOR = '::';

const compareValues = (left, right) => left.localeCompare(right, undefined, {
    numeric: true,
    sensitivity: 'base',
});

const encodeTrait = ({ type, value }) => `${type}${VALUE_SEPARATOR}${value}`;

const formatTrait = ({ type, value }) => `${type} • ${value}`;

const buildTraitCatalog = (mints) => {
    const valuesByType = new Map(TRAIT_TYPE_ORDER.map(type => [type, new Set()]));

    for (const mint of mints) {
        for (const attribute of mint.Attributes || []) {
            const values = valuesByType.get(attribute.trait_type);
            if (values && attribute.value !== undefined && attribute.value !== null) {
                values.add(String(attribute.value).trim());
            }
        }
    }

    return TRAIT_TYPE_ORDER.flatMap(type =>
        [...valuesByType.get(type)]
            .sort(compareValues)
            .map(value => ({ type, value }))
    );
};

const loadTraitCatalog = (dataPath = DEFAULT_DATA_PATH) => {
    const mints = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
    return buildTraitCatalog(mints);
};

const findExactTrait = (type, value, catalog) => catalog.find(trait =>
    trait.type.toLowerCase() === type.trim().toLowerCase()
    && trait.value.toLowerCase() === value.trim().toLowerCase()
);

const resolveTrait = (input, catalog) => {
    const rawValue = input?.trim();
    if (!rawValue) return { trait: null };

    const separatorIndex = rawValue.indexOf(VALUE_SEPARATOR);
    if (separatorIndex !== -1) {
        const type = rawValue.slice(0, separatorIndex);
        const value = rawValue.slice(separatorIndex + VALUE_SEPARATOR.length);
        const trait = findExactTrait(type, value, catalog);
        return trait ? { trait } : { error: 'unknown' };
    }

    // Prefix commands can use a readable "Type: value" form as well.
    const readableMatch = rawValue.match(/^([^:]+):\s*(.+)$/);
    if (readableMatch) {
        const trait = findExactTrait(readableMatch[1], readableMatch[2], catalog);
        return trait ? { trait } : { error: 'unknown' };
    }

    const matches = catalog.filter(trait =>
        trait.value.toLowerCase() === rawValue.toLowerCase()
    );

    if (matches.length === 1) return { trait: matches[0] };
    if (matches.length > 1) return { error: 'ambiguous', matches };
    return { error: 'unknown' };
};

const getAutocompleteChoices = (focusedValue, catalog, limit = 25) => {
    const query = focusedValue.trim().toLowerCase();
    const matches = query
        ? catalog.filter(trait =>
            trait.type.toLowerCase().includes(query)
            || trait.value.toLowerCase().includes(query)
            || formatTrait(trait).toLowerCase().includes(query)
        )
        : catalog;

    return matches.slice(0, limit).map(trait => ({
        name: `${trait.type === 'Title' ? '⭐ ' : ''}${formatTrait(trait)}`.slice(0, 100),
        value: encodeTrait(trait).slice(0, 100),
    }));
};

module.exports = {
    TRAIT_TYPE_ORDER,
    buildTraitCatalog,
    encodeTrait,
    formatTrait,
    getAutocompleteChoices,
    loadTraitCatalog,
    resolveTrait,
};
