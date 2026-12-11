import crypto from 'node:crypto';
import { storeDelete, storeGet, storeSet } from './store.js';

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 60 * 1000; // 60 segundos
export const SECURITY_STATE_TTL_SECONDS = 60 * 60 * 24; // 24 horas
export const SESSION_COOKIE_NAME = 'elaroma_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 días

let warnedMissingSecret = false;

export function getAuthSecret() {
    if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
        return process.env.AUTH_SECRET;
    }
    if (process.env.VERCEL_ENV === 'production' && !warnedMissingSecret) {
        warnedMissingSecret = true;
        console.error('[security] AUTH_SECRET no está definido en producción. Configúralo en las variables de entorno de Vercel.');
    }
    const seed = process.env.VERCEL_PROJECT_ID || 'elaroma-local-dev-secret-v1';
    return crypto.createHash('sha256').update(`elaroma-fallback::${seed}`).digest('hex');
}

export function sha256Hex(value) {
    return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
    if (!storedHash || typeof storedHash !== 'string') return false;
    const parts = storedHash.split(':');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, expectedHex] = parts;
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derivedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

function signHmac(payloadB64) {
    return crypto
        .createHmac('sha256', getAuthSecret())
        .update(payloadB64)
        .digest('base64url');
}

export function createSessionToken(user) {
    const payload = {
        sub: user.id || user.email,
        id: user.id || user.email,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        role: user.role === 'admin' ? 'admin' : 'customer',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = signHmac(payloadB64);
    return `${payloadB64}.${signature}`;
}

export function verifySessionToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sig] = parts;
    const expectedSig = signHmac(payloadB64);

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return null;
    }

    try {
        const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
        if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
            return null;
        }
        return {
            id: payload.id || payload.sub,
            name: payload.name,
            email: payload.email,
            phone: payload.phone || '',
            role: payload.role === 'admin' ? 'admin' : 'customer'
        };
    } catch {
        return null;
    }
}

export function parseCookies(cookieHeader) {
    const map = {};
    if (!cookieHeader) return map;
    for (const part of cookieHeader.split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        const name = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        if (name) map[name] = decodeURIComponent(val);
    }
    return map;
}

export function getSessionFromRequest(request) {
    const cookies = parseCookies(request.headers.get('cookie'));
    const token = cookies[SESSION_COOKIE_NAME];
    return verifySessionToken(token);
}

export function requireAuth(request) {
    const user = getSessionFromRequest(request);
    if (!user) {
        return {
            ok: false,
            response: jsonNoStore(
                { error: 'Debes iniciar sesión para acceder a este recurso.', code: 'UNAUTHORIZED' },
                { status: 401 }
            )
        };
    }
    return { ok: true, user };
}

export function requireRole(request, requiredRole = 'admin') {
    const auth = requireAuth(request);
    if (!auth.ok) return auth;
    if (auth.user.role !== requiredRole) {
        return {
            ok: false,
            user: auth.user,
            forbidden: true,
            response: jsonNoStore(
                { error: 'No tienes permisos para realizar esta acción.', code: 'FORBIDDEN' },
                { status: 403 }
            )
        };
    }
    return auth;
}

function isHttpsRequest(request) {
    const proto = request.headers.get('x-forwarded-proto');
    if (proto) return proto.split(',')[0].trim() === 'https';
    try {
        return new URL(request.url).protocol === 'https:';
    } catch {
        return process.env.VERCEL === '1';
    }
}

export function buildSessionCookie(token, request) {
    const attrs = [
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${SESSION_TTL_SECONDS}`
    ];
    if (isHttpsRequest(request)) {
        attrs.push('Secure');
    }
    return attrs.join('; ');
}

export function buildClearSessionCookie(request) {
    const attrs = [
        `${SESSION_COOKIE_NAME}=`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        'Max-Age=0'
    ];
    if (isHttpsRequest(request)) {
        attrs.push('Secure');
    }
    return attrs.join('; ');
}

export function getClientIp(request) {
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) {
        return forwarded.split(',')[0].trim();
    }
    const realIp = request.headers.get('x-real-ip');
    if (realIp) return realIp.trim();
    return '127.0.0.1';
}

function securityKeys(ip, email) {
    const keys = [`sec:ip:${sha256Hex(ip || 'unknown')}`];
    if (email) {
        keys.push(`sec:acct:${sha256Hex(email.trim().toLowerCase())}`);
    }
    return keys;
}

function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') {
        return { failedAttempts: 0, lockUntil: 0, captchaRequired: false };
    }
    return {
        failedAttempts: Number(raw.failedAttempts) || 0,
        lockUntil: Number(raw.lockUntil) || 0,
        captchaRequired: Boolean(raw.captchaRequired)
    };
}

export function formatPublicSecurity(state, now = Date.now()) {
    const isLocked = state.lockUntil > now;
    const lockRemainingSeconds = isLocked ? Math.ceil((state.lockUntil - now) / 1000) : 0;
    const cycleUsed = state.failedAttempts === 0
        ? 0
        : (state.failedAttempts % MAX_LOGIN_ATTEMPTS === 0 ? MAX_LOGIN_ATTEMPTS : state.failedAttempts % MAX_LOGIN_ATTEMPTS);
    const remainingBeforeLock = isLocked ? 0 : (MAX_LOGIN_ATTEMPTS - (state.failedAttempts % MAX_LOGIN_ATTEMPTS));

    return {
        failedAttempts: state.failedAttempts,
        cycleAttempts: cycleUsed,
        maxAttempts: MAX_LOGIN_ATTEMPTS,
        remainingAttempts: remainingBeforeLock,
        isLocked,
        lockRemainingSeconds,
        lockUntil: isLocked ? state.lockUntil : 0,
        captchaRequired: state.captchaRequired
    };
}

export async function getLoginSecurityState(ip, email = '') {
    const keys = securityKeys(ip, email);
    const states = await Promise.all(keys.map(k => storeGet(k)));
    const normalized = states.map(normalizeState);

    return normalized.reduce((acc, cur) => ({
        failedAttempts: Math.max(acc.failedAttempts, cur.failedAttempts),
        lockUntil: Math.max(acc.lockUntil, cur.lockUntil),
        captchaRequired: acc.captchaRequired || cur.captchaRequired
    }), { failedAttempts: 0, lockUntil: 0, captchaRequired: false });
}

export async function recordFailedLogin(ip, email = '', now = Date.now()) {
    const current = await getLoginSecurityState(ip, email);
    const failedAttempts = current.failedAttempts + 1;
    const captchaRequired = current.captchaRequired || failedAttempts >= MAX_LOGIN_ATTEMPTS;
    const shouldLock = failedAttempts % MAX_LOGIN_ATTEMPTS === 0;
    const lockUntil = shouldLock ? now + LOCKOUT_DURATION_MS : 0;

    const next = { failedAttempts, lockUntil, captchaRequired };
    const keys = securityKeys(ip, email);
    await Promise.all(keys.map(k => storeSet(k, next, SECURITY_STATE_TTL_SECONDS)));
    return next;
}

export async function clearLoginSecurityState(ip, email = '') {
    const keys = securityKeys(ip, email);
    await Promise.all(keys.map(k => storeDelete(k)));
}

export function jsonNoStore(body, init = {}) {
    const headers = new Headers(init.headers || {});
    headers.set('Content-Type', 'application/json; charset=utf-8');
    headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    return new Response(JSON.stringify(body), {
        status: init.status || 200,
        headers
    });
}
