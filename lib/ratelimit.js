import { metric } from '@vercel/functions';
import { getClientIp, jsonNoStore, sha256Hex } from './security.js';
import { storeGet, storeSet } from './store.js';

export const RATE_LIMIT_MAX = 20; // Máximo 20 peticiones por minuto
export const RATE_LIMIT_WINDOW_SECONDS = 60;

async function incrementWindowCounter(bucketKey, now, windowMs) {
    const existing = await storeGet(bucketKey);
    if (!existing || typeof existing !== 'object' || !existing.resetAt || now >= existing.resetAt) {
        const fresh = { count: 1, resetAt: now + windowMs };
        await storeSet(bucketKey, fresh, Math.ceil(windowMs / 1000) + 5);
        return fresh;
    }
    const updated = { count: Number(existing.count || 0) + 1, resetAt: existing.resetAt };
    const remainingSecs = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    await storeSet(bucketKey, updated, remainingSecs + 5);
    return updated;
}

/**
 * Aplica rate limiting de 20 peticiones por minuto por IP y (si hay sesión) por usuario.
 */
export async function checkRateLimit(request, { route = 'api', user = null, limit = RATE_LIMIT_MAX, windowSeconds = RATE_LIMIT_WINDOW_SECONDS } = {}) {
    const now = Date.now();
    const windowMs = windowSeconds * 1000;
    const ip = getClientIp(request);

    const keys = [`rl:ip:${sha256Hex(ip)}`];
    if (user?.id || user?.email) {
        keys.push(`rl:usr:${sha256Hex(user.id || user.email)}`);
    }

    const counters = await Promise.all(keys.map(k => incrementWindowCounter(k, now, windowMs)));
    const highest = counters.reduce((acc, cur) => (cur.count > acc.count ? cur : acc), counters[0]);

    const remaining = Math.max(0, limit - highest.count);
    const retryAfter = Math.max(1, Math.ceil((highest.resetAt - now) / 1000));
    const headers = {
        'X-RateLimit-Limit': String(limit),
        'X-RateLimit-Remaining': String(remaining),
        'X-RateLimit-Reset': String(Math.floor(highest.resetAt / 1000))
    };

    if (highest.count > limit) {
        metric('api.rate_limited', 1, { route });
        return {
            allowed: false,
            headers,
            response: jsonNoStore(
                {
                    error: `Has superado el límite de ${limit} peticiones por minuto. Intenta de nuevo en ${retryAfter}s.`,
                    code: 'RATE_LIMITED',
                    retryAfterSeconds: retryAfter
                },
                {
                    status: 429,
                    headers: {
                        ...headers,
                        'Retry-After': String(retryAfter)
                    }
                }
            )
        };
    }

    return { allowed: true, headers, remaining, retryAfter };
}

export function attachRateLimitHeaders(response, rlHeaders) {
    if (!rlHeaders) return response;
    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(rlHeaders)) {
        headers.set(k, v);
    }
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
    });
}
