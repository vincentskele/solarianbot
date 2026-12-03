const normalizeTitle = (value) => {
    if (!value) return null;
    return value.toString().trim().replace(/\s+/g, ' ').toUpperCase();
};

const getTitle = (attributes) => {
    if (!Array.isArray(attributes)) return null;
    const title = attributes.find(attribute =>
        typeof attribute?.trait_type === 'string' && attribute.trait_type.toLowerCase() === 'title'
    );
    return title?.value || null;
};

module.exports = { getTitle, normalizeTitle };
