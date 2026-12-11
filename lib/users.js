import { hashPassword, sha256Hex } from './security.js';
import { storeGet, storeSet } from './store.js';

const USER_TTL_SECONDS = 60 * 60 * 24 * 365;
const DEMO_EMAIL = 'cliente@elaroma.com';
let cachedDemoUser = null;

function getDemoUser() {
    if (!cachedDemoUser) {
        cachedDemoUser = {
            name: 'Cliente El Aroma',
            email: DEMO_EMAIL,
            phone: '+58 412 555 0000',
            passwordHash: hashPassword('Aroma2026!'),
            createdAt: '2026-01-01T00:00:00.000Z'
        };
    }
    return cachedDemoUser;
}

function userKey(email) {
    return `user:${sha256Hex(email.trim().toLowerCase())}`;
}

function ordersKey(email) {
    return `orders:${sha256Hex(email.trim().toLowerCase())}`;
}

export async function findUserByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return null;

    const stored = await storeGet(userKey(normalized));
    if (stored) return stored;

    if (normalized === DEMO_EMAIL) {
        return getDemoUser();
    }
    return null;
}

export async function createUser({ name, email, phone = '', password }) {
    const normalized = email.trim().toLowerCase();
    const existing = await findUserByEmail(normalized);
    if (existing) {
        return { ok: false, error: 'Ya existe una cuenta registrada con ese correo. Inicia sesión.' };
    }

    const user = {
        name: name.trim(),
        email: normalized,
        phone: String(phone || '').trim().slice(0, 30),
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString()
    };

    await storeSet(userKey(normalized), user, USER_TTL_SECONDS);
    return {
        ok: true,
        user: { name: user.name, email: user.email, phone: user.phone }
    };
}

export async function getUserOrders(email) {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return [];
    const orders = await storeGet(ordersKey(normalized));
    return Array.isArray(orders) ? orders : [];
}

export async function addUserOrder(email, order) {
    const normalized = String(email || '').trim().toLowerCase();
    const orders = await getUserOrders(normalized);
    orders.push(order);
    const trimmed = orders.slice(-50);
    await storeSet(ordersKey(normalized), trimmed, USER_TTL_SECONDS);
    return order;
}
