const fetch = require('node-fetch');

const DEFAULT_API_BASE_URL = 'https://api-mainnet.magiceden.dev/v2';
const COLLECTION_SYMBOL = 'solarians';

const getListingUrl = (mint) => `https://magiceden.io/item-details/${encodeURIComponent(mint)}`;

const formatPrice = (price, maximumFractionDigits = 4) => {
    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice)) return 'Unknown';
    return numericPrice.toLocaleString('en-US', { maximumFractionDigits });
};

class MarketplaceError extends Error {
    constructor(message, status) {
        super(message);
        this.name = 'MarketplaceError';
        this.status = status;
    }
}

const buildListingsUrl = (trait, apiBaseUrl = DEFAULT_API_BASE_URL) => {
    const url = new URL(`${apiBaseUrl}/collections/${COLLECTION_SYMBOL}/listings`);
    url.searchParams.set('offset', '0');
    url.searchParams.set('limit', '1');
    url.searchParams.set('sort', 'listPrice');
    url.searchParams.set('sort_direction', 'asc');
    url.searchParams.set('listingAggMode', 'true');

    if (trait) {
        url.searchParams.set('attributes', JSON.stringify([[
            { traitType: trait.type, value: trait.value },
        ]]));
    }

    return url;
};

const fetchLowestListing = async (trait, options = {}) => {
    const fetchImpl = options.fetchImpl || fetch;
    const apiBaseUrl = options.apiBaseUrl || process.env.MAGIC_EDEN_API_URL || DEFAULT_API_BASE_URL;
    const timeoutMs = options.timeoutMs || 10000;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetchImpl(buildListingsUrl(trait, apiBaseUrl), {
            headers: { accept: 'application/json' },
            signal: controller.signal,
        });

        if (!response.ok) {
            throw new MarketplaceError(
                `Marketplace request failed with status ${response.status}`,
                response.status
            );
        }

        const listings = await response.json();
        if (!Array.isArray(listings)) {
            throw new MarketplaceError('Marketplace returned an unexpected response');
        }

        return listings[0] || null;
    } catch (error) {
        if (error.name === 'AbortError') {
            throw new MarketplaceError('Marketplace request timed out');
        }
        throw error;
    } finally {
        clearTimeout(timeout);
    }
};

module.exports = {
    MarketplaceError,
    buildListingsUrl,
    fetchLowestListing,
    formatPrice,
    getListingUrl,
};
