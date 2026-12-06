const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

function readVoltConfig() {
    const filename = process.env.VOLT_ENV_PATH || path.resolve(__dirname, '../../../volt1/.env');
    try {
        return dotenv.parse(fs.readFileSync(filename));
    } catch (error) {
        if (error.code === 'ENOENT') return {};
        throw error;
    }
}

function base64url(value) {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function createVoltToken(discordId, secret) {
    const now = Math.floor(Date.now() / 1000);
    const header = base64url({ alg: 'HS256', typ: 'JWT' });
    const payload = base64url({ userId: String(discordId), iat: now, exp: now + 60 });
    const signature = crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
    return `${header}.${payload}.${signature}`;
}

async function fetchVoltProfile(discordId, { fetchImpl = globalThis.fetch } = {}) {
    if (!/^\d{15,25}$/.test(String(discordId))) throw new Error('Invalid Discord account ID');
    if (typeof fetchImpl !== 'function') throw new Error('Fetch is unavailable');

    const config = readVoltConfig();
    const secret = process.env.VOLT_JWT_SECRET || config.JWT_SECRET;
    if (!secret) throw new Error('Volt JWT secret is not configured');
    const apiUrl = process.env.VOLT_API_URL || `http://127.0.0.1:${config.SERVER_PORT || 3003}`;
    const url = new URL(`/api/holder/${encodeURIComponent(discordId)}`, apiUrl);
    const response = await fetchImpl(url, {
        headers: { Authorization: `Bearer ${createVoltToken(discordId, secret)}` },
        signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Volt profile returned HTTP ${response.status}`);
    const profile = await response.json();
    if (!profile || !Array.isArray(profile.tokens)) return { discordId: String(discordId), tokens: [] };
    return profile;
}

module.exports = { createVoltToken, fetchVoltProfile };
