import { getCache } from '@vercel/functions';

const memoryFallback = new Map();

function getUpstashConfig() {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
    if (url && token) {
        return { url: url.replace(/\/+$/, ''), token };
    }
    return null;
}

async function upstashCommand(command) {
    const cfg = getUpstashConfig();
    const res = await fetch(cfg.url, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${cfg.token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(command)
    });
    if (!res.ok) {
        throw new Error(`Upstash REST error (${res.status})`);
    }
    const data = await res.json();
    if (data.error) {
        throw new Error(`Upstash command error: ${data.error}`);
    }
    return data.result;
}

function getRuntimeCache() {
    if (process.env.VERCEL === '1') {
        return getCache({ namespace: 'elaroma-auth' });
    }
    return null;
}

export function getStoreBackendName() {
    if (getUpstashConfig()) return 'upstash-redis';
    if (process.env.VERCEL === '1') return 'vercel-runtime-cache';
    return 'memory-local';
}

export async function storeGet(key) {
    if (getUpstashConfig()) {
        const raw = await upstashCommand(['GET', key]);
        if (raw == null) return null;
        try {
            return JSON.parse(raw);
        } catch {
            return raw;
        }
    }

    const runtimeCache = getRuntimeCache();
    if (runtimeCache) {
        try {
            const val = await runtimeCache.get(key);
            return val ?? null;
        } catch (err) {
            console.error('[storeGet] Runtime Cache fallback:', err);
        }
    }

    const entry = memoryFallback.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
        memoryFallback.delete(key);
        return null;
    }
    return entry.value;
}

export async function storeSet(key, value, ttlSeconds = 86400) {
    if (getUpstashConfig()) {
        const serialized = JSON.stringify(value);
        if (ttlSeconds && ttlSeconds > 0) {
            await upstashCommand(['SET', key, serialized, 'EX', String(Math.ceil(ttlSeconds))]);
        } else {
            await upstashCommand(['SET', key, serialized]);
        }
        return;
    }

    const runtimeCache = getRuntimeCache();
    if (runtimeCache) {
        try {
            const options = ttlSeconds && ttlSeconds > 0 ? { ttl: Math.ceil(ttlSeconds) } : { ttl: 60 * 60 * 24 * 30 };
            await runtimeCache.set(key, value, options);
            return;
        } catch (err) {
            console.error('[storeSet] Runtime Cache fallback:', err);
        }
    }

    const expiresAt = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : 0;
    memoryFallback.set(key, { value, expiresAt });
}

export async function storeDelete(key) {
    if (getUpstashConfig()) {
        await upstashCommand(['DEL', key]);
        return;
    }

    const runtimeCache = getRuntimeCache();
    if (runtimeCache) {
        try {
            await runtimeCache.delete(key);
            return;
        } catch (err) {
            console.error('[storeDelete] Runtime Cache fallback:', err);
        }
    }

    memoryFallback.delete(key);
}

export function __clearLocalStoreForTests() {
    memoryFallback.clear();
}
