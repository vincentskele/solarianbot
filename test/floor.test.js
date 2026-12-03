const test = require('node:test');
const assert = require('node:assert/strict');
const {
    buildTraitCatalog,
    getAutocompleteChoices,
    resolveTrait,
} = require('../src/lib/trait-catalog');
const { buildListingsUrl, fetchLowestListing } = require('../src/lib/marketplace');

const sampleMints = [
    {
        Attributes: [
            { trait_type: 'Feet', value: 'bigboy 1' },
            { trait_type: 'Title', value: 'Commander' },
            { trait_type: 'Eyes', value: 'bigboy 1' },
        ],
    },
    {
        Attributes: [
            { trait_type: 'Title', value: 'Drone' },
            { trait_type: 'Antenna', value: 'tesla 2' },
        ],
    },
];

test('trait catalog puts titles first and removes duplicates', () => {
    const catalog = buildTraitCatalog(sampleMints);
    assert.deepEqual(catalog.slice(0, 2), [
        { type: 'Title', value: 'Commander' },
        { type: 'Title', value: 'Drone' },
    ]);
    assert.equal(catalog.filter(item => item.type === 'Title').length, 2);
});

test('autocomplete is organized, searchable, and capped at 25 choices', () => {
    const catalog = buildTraitCatalog(sampleMints);
    const initial = getAutocompleteChoices('', catalog);
    assert.match(initial[0].name, /^⭐ Title/);

    const filtered = getAutocompleteChoices('bigboy', catalog);
    assert.deepEqual(filtered.map(choice => choice.name), [
        'Eyes • bigboy 1',
        'Feet • bigboy 1',
    ]);
    assert.ok(getAutocompleteChoices('', Array(30).fill({ type: 'Title', value: 'Drone' })).length <= 25);
});

test('trait resolver requires a category when a value is ambiguous', () => {
    const catalog = buildTraitCatalog(sampleMints);
    assert.equal(resolveTrait('bigboy 1', catalog).error, 'ambiguous');
    assert.deepEqual(resolveTrait('Eyes::bigboy 1', catalog).trait, {
        type: 'Eyes',
        value: 'bigboy 1',
    });
    assert.deepEqual(resolveTrait('Title: Commander', catalog).trait, {
        type: 'Title',
        value: 'Commander',
    });
});

test('marketplace URL requests the lowest aggregated exact-trait listing', () => {
    const url = buildListingsUrl({ type: 'Title', value: 'Commander' });
    assert.equal(url.searchParams.get('sort'), 'listPrice');
    assert.equal(url.searchParams.get('sort_direction'), 'asc');
    assert.equal(url.searchParams.get('listingAggMode'), 'true');
    assert.deepEqual(JSON.parse(url.searchParams.get('attributes')), [[
        { traitType: 'Title', value: 'Commander' },
    ]]);
});

test('marketplace client returns the first listing', async () => {
    let requestedUrl;
    const expected = { tokenMint: 'mint-address', price: 1.25 };
    const fetchImpl = async url => {
        requestedUrl = url;
        return { ok: true, json: async () => [expected] };
    };

    const listing = await fetchLowestListing(null, {
        fetchImpl,
        apiBaseUrl: 'https://example.test/v2',
    });

    assert.equal(listing, expected);
    assert.equal(requestedUrl.hostname, 'example.test');
    assert.equal(requestedUrl.searchParams.get('limit'), '1');
});
