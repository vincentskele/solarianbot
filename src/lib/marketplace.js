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

const buildListingsUrl = (trait, apiBaseUrl = DEFAULT_API_BASE_URL, limit = 1) => {
    const url = new URL(`${apiBaseUrl}/collections/${COLLECTION_SYMBOL}/listings`);
    url.searchParams.set('offset', '0');
    url.searchParams.set('limit', String(limit));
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

const getApiBaseUrl = options => options.apiBaseUrl || process.env.MAGIC_EDEN_API_URL || DEFAULT_API_BASE_URL;

const fetchMarketplaceArray = async (url, options) => {
    const fetchImpl = options.fetchImpl || fetch;
    const timeoutMs = options.timeoutMs || 10000;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetchImpl(url, {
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

        return listings;
    } catch (error) {
        if (error.name === 'AbortError') {
            throw new MarketplaceError('Marketplace request timed out');
        }
        throw error;
    } finally {
        clearTimeout(timeout);
    }
};

const fetchListings = (trait, limit, options = {}) =>
    fetchMarketplaceArray(buildListingsUrl(trait, getApiBaseUrl(options), limit), options);

const fetchLowestListing = async (trait, options = {}) => {
    const [listing] = await fetchListings(trait, 1, options);
    return listing || null;
};

async function fetchTopSales(options = {}) {
    const pageSize = 500;
    const sales = new Map();
    for (let offset = 0; offset < 2500; offset += pageSize) {
        const url = new URL(getApiBaseUrl(options) + '/collections/' + COLLECTION_SYMBOL + '/activities');
        url.searchParams.set('offset', String(offset));
        url.searchParams.set('limit', String(pageSize));
        url.searchParams.set('type', 'buyNow');
        const activities = await fetchMarketplaceArray(url, options);
        for (const sale of activities) {
            if (sale.type !== 'buyNow' || !sale.signature || !sale.tokenMint || !(sale.price > 0) ||
                !Number.isFinite(sale.price)) continue;
            sales.set(sale.signature + ':' + sale.tokenMint, sale);
        }
        if (activities.length < pageSize) break;
    }
    return { scanned: sales.size, sales: [...sales.values()].sort((a, b) => b.price - a.price).slice(0, 5) };
}

module.exports = {
    MarketplaceError,
    buildListingsUrl,
    fetchListings,
    fetchLowestListing,
    fetchTopSales,
    formatPrice,
    getListingUrl,
};
