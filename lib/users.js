import crypto from 'node:crypto';
import { DELIVERY_FEE, sanitizeCartItems } from './catalog.js';
import { isPostgresConfigured, runWithRlsContext } from './db.js';
import { hashPassword, sha256Hex } from './security.js';
import { storeDelete, storeGet, storeSet } from './store.js';
import { sanitizePhone, sanitizeText } from './validation.js';

const DATA_TTL_SECONDS = 60 * 60 * 24 * 365;
const DEMO_EMAIL = 'cliente@elaroma.com';
const DEMO_USER_ID = '00000000-0000-4000-8000-000000000001';
const ADMIN_ORDERS_INDEX_KEY = 'orders:all_admin';
const CONTACT_MESSAGES_KEY = 'contact:messages';
const VALID_ORDER_STATUSES = new Set(['En preparación', 'Listo para recoger', 'En camino', 'Entregado', 'Cancelado']);
let cachedDemoUser = null;

export function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
}

function resolveRoleForEmail(email) {
    const normalized = normalizeEmail(email);
    const adminList = String(process.env.ADMIN_EMAILS || '')
        .split(',')
        .map(s => s.trim().toLowerCase())
        .filter(Boolean);
    return adminList.includes(normalized) ? 'admin' : 'customer';
}

function getDemoUser() {
    if (!cachedDemoUser) {
        cachedDemoUser = {
            id: DEMO_USER_ID,
            name: 'Cliente El Aroma',
            email: DEMO_EMAIL,
            phone: '+58 412 555 0000',
            role: resolveRoleForEmail(DEMO_EMAIL),
            passwordHash: hashPassword('Aroma2026!'),
            createdAt: '2026-01-01T00:00:00.000Z'
        };
    }
    return cachedDemoUser;
}

function userKey(email) {
    return `user:${sha256Hex(normalizeEmail(email))}`;
}

function cartKey(email) {
    return `cart:${sha256Hex(normalizeEmail(email))}`;
}

function ordersKey(email) {
    return `orders:${sha256Hex(normalizeEmail(email))}`;
}

export async function findUserByEmail(email) {
    const normalized = normalizeEmail(email);
    if (!normalized) return null;

    if (isPostgresConfigured()) {
        if (normalized === DEMO_EMAIL) {
            const demo = getDemoUser();
            await runWithRlsContext({ userId: '', role: 'system' }, (sql) => [
                sql`
                    INSERT INTO users (id, name, email, phone, role, password_hash)
                    VALUES (${demo.id}::uuid, ${demo.name}, ${demo.email}, ${demo.phone}, ${demo.role}, ${demo.passwordHash})
                    ON CONFLICT (email) DO NOTHING
                `
            ]);
        }
        const [rows] = await runWithRlsContext({ userId: '', role: 'system' }, (sql) => [
            sql`
                SELECT id, name, email, phone, role, password_hash AS "passwordHash", created_at AS "createdAt"
                FROM users
                WHERE LOWER(email) = ${normalized}
                LIMIT 1
            `
        ]);
        return rows?.[0] || null;
    }

    const stored = await storeGet(userKey(normalized));
    if (stored) {
        return {
            id: stored.id || DEMO_USER_ID,
            role: stored.role || resolveRoleForEmail(normalized),
            ...stored
        };
    }

    if (normalized === DEMO_EMAIL) {
        return getDemoUser();
    }
    return null;
}

export async function createUser({ name, email, phone = '', password }) {
    const normalized = normalizeEmail(email);
    const cleanName = sanitizeText(name, { maxLength: 80 });
    const cleanPhone = sanitizePhone(phone);
    const role = resolveRoleForEmail(normalized);
    const passwordHash = hashPassword(password);

    if (isPostgresConfigured()) {
        try {
            const [rows] = await runWithRlsContext({ userId: '', role: 'system' }, (sql) => [
                sql`
                    INSERT INTO users (name, email, phone, role, password_hash)
                    VALUES (${cleanName}, ${normalized}, ${cleanPhone}, ${role}, ${passwordHash})
                    RETURNING id, name, email, phone, role
                `
            ]);
            return { ok: true, user: rows[0] };
        } catch (err) {
            if (err?.code === '23505') {
                return { ok: false, error: 'Ya existe una cuenta registrada con ese correo electrónico. Inicia sesión.' };
            }
            throw err;
        }
    }

    const existing = await findUserByEmail(normalized);
    if (existing) {
        return { ok: false, error: 'Ya existe una cuenta registrada con ese correo electrónico. Inicia sesión.' };
    }

    const user = {
        id: crypto.randomUUID(),
        name: cleanName,
        email: normalized,
        phone: cleanPhone,
        role,
        passwordHash,
        createdAt: new Date().toISOString()
    };

    await storeSet(userKey(normalized), user, DATA_TTL_SECONDS);
    return {
        ok: true,
        user: { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role }
    };
}

// ---------- Carrito persistente vinculado al usuario (con RLS en Postgres) ----------
export async function getUserCart(user) {
    if (!user?.email) return [];

    if (isPostgresConfigured() && user.id) {
        const [rows] = await runWithRlsContext({ userId: user.id, role: user.role || 'customer' }, (sql) => [
            sql`
                SELECT product_id, quantity
                FROM cart_items
                WHERE user_id = ${user.id}::uuid
                ORDER BY id ASC
            `
        ]);
        return sanitizeCartItems(rows || []);
    }

    const stored = await storeGet(cartKey(user.email));
    return sanitizeCartItems(stored);
}

export async function setUserCart(user, rawItems) {
    const clean = sanitizeCartItems(rawItems);
    if (!user?.email) return clean;

    if (isPostgresConfigured() && user.id) {
        await runWithRlsContext({ userId: user.id, role: user.role || 'customer' }, (sql) => [
            sql`DELETE FROM cart_items WHERE user_id = ${user.id}::uuid`,
            ...clean.map(item => sql`
                INSERT INTO cart_items (user_id, product_id, quantity, updated_at)
                VALUES (${user.id}::uuid, ${item.product_id}, ${item.quantity}, NOW())
                ON CONFLICT (user_id, product_id)
                DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = NOW()
            `)
        ]);
        return clean;
    }

    if (clean.length === 0) {
        await storeDelete(cartKey(user.email));
    } else {
        await storeSet(
            cartKey(user.email),
            clean.map(i => ({ product_id: i.product_id, quantity: i.quantity })),
            DATA_TTL_SECONDS
        );
    }
    return clean;
}

export async function mergeUserCart(user, localRawItems) {
    const existing = await getUserCart(user);
    const merged = sanitizeCartItems([...existing, ...(Array.isArray(localRawItems) ? localRawItems : [])]);
    return setUserCart(user, merged);
}

export async function clearUserCart(user) {
    return setUserCart(user, []);
}

// ---------- Pedidos relacionales (orders + order_items con RLS) ----------
export async function createOrderWithItems({ user, rawItems, mode, address, notes }) {
    const items = sanitizeCartItems(rawItems);
    if (items.length === 0) {
        return { ok: false, status: 400, error: 'Tu carrito está vacío o contiene productos inválidos.' };
    }

    const safeMode = mode === 'delivery' ? 'delivery' : 'pickup';
    const cleanAddress = safeMode === 'delivery' ? sanitizeText(address, { maxLength: 200 }) : '';
    const cleanNotes = sanitizeText(notes, { maxLength: 300, allowNewlines: true });

    if (safeMode === 'delivery' && cleanAddress.length < 6) {
        return { ok: false, status: 400, error: 'Escribe la dirección de entrega (mínimo 6 caracteres).' };
    }

    const subtotal = Number(items.reduce((sum, i) => sum + i.line_subtotal, 0).toFixed(2));
    const deliveryFee = safeMode === 'delivery' ? DELIVERY_FEE : 0;
    const total = Number((subtotal + deliveryFee).toFixed(2));
    const orderId = `EA-${String(Date.now()).slice(-6)}-${crypto.randomInt(10, 99)}`;
    const createdAtIso = new Date().toISOString();

    const orderItems = items.map(i => ({
        product_id: i.product_id,
        product_name: i.name,
        name: i.name,
        quantity: i.quantity,
        unit_price: i.unit_price,
        price: i.unit_price,
        line_subtotal: i.line_subtotal
    }));

    const orderRecord = {
        id: orderId,
        user_id: user.id || user.email,
        customer_email: user.email,
        mode: safeMode,
        address: cleanAddress,
        notes: cleanNotes,
        subtotal,
        delivery_fee: deliveryFee,
        delivery: deliveryFee,
        total,
        status: 'En preparación',
        created_at: createdAtIso,
        date: new Date(createdAtIso).toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' }),
        items: orderItems
    };

    if (isPostgresConfigured() && user.id) {
        await runWithRlsContext({ userId: user.id, role: user.role || 'customer' }, (sql) => [
            sql`
                INSERT INTO orders (id, user_id, mode, address, notes, subtotal, delivery_fee, total, status)
                VALUES (
                    ${orderId},
                    ${user.id}::uuid,
                    ${safeMode},
                    ${cleanAddress},
                    ${cleanNotes},
                    ${subtotal},
                    ${deliveryFee},
                    ${total},
                    ${orderRecord.status}
                )
            `,
            ...orderItems.map(item => sql`
                INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, line_subtotal)
                VALUES (
                    ${orderId},
                    ${item.product_id},
                    ${item.product_name},
                    ${item.quantity},
                    ${item.unit_price},
                    ${item.line_subtotal}
                )
            `),
            sql`DELETE FROM cart_items WHERE user_id = ${user.id}::uuid`
        ]);
        return { ok: true, order: orderRecord };
    }

    const existingOrders = await getUserOrdersWithItems(user);
    existingOrders.unshift(orderRecord);
    await storeSet(ordersKey(user.email), existingOrders.slice(0, 50), DATA_TTL_SECONDS);

    const adminList = (await storeGet(ADMIN_ORDERS_INDEX_KEY)) || [];
    adminList.unshift(orderRecord);
    await storeSet(ADMIN_ORDERS_INDEX_KEY, adminList.slice(0, 100), DATA_TTL_SECONDS);

    await clearUserCart(user);
    return { ok: true, order: orderRecord };
}

export async function getUserOrdersWithItems(user) {
    if (!user?.email) return [];

    if (isPostgresConfigured() && user.id) {
        const [orderRows] = await runWithRlsContext({ userId: user.id, role: user.role || 'customer' }, (sql) => [
            sql`
                SELECT id, user_id, mode, address, notes, subtotal, delivery_fee, total, status, created_at
                FROM orders
                WHERE user_id = ${user.id}::uuid
                ORDER BY created_at DESC
                LIMIT 50
            `
        ]);
        if (!orderRows || orderRows.length === 0) return [];

        const orderIds = orderRows.map(o => o.id);
        const [itemRows] = await runWithRlsContext({ userId: user.id, role: user.role || 'customer' }, (sql) => [
            sql`
                SELECT id, order_id, product_id, product_name, quantity, unit_price, line_subtotal
                FROM order_items
                WHERE order_id = ANY(${orderIds})
                ORDER BY id ASC
            `
        ]);

        const itemsByOrder = new Map();
        for (const row of itemRows || []) {
            const list = itemsByOrder.get(row.order_id) || [];
            list.push({
                product_id: Number(row.product_id),
                product_name: row.product_name,
                name: row.product_name,
                quantity: Number(row.quantity),
                unit_price: Number(row.unit_price),
                price: Number(row.unit_price),
                line_subtotal: Number(row.line_subtotal)
            });
            itemsByOrder.set(row.order_id, list);
        }

        return orderRows.map(o => ({
            id: o.id,
            user_id: o.user_id,
            mode: o.mode,
            address: o.address,
            notes: o.notes,
            subtotal: Number(o.subtotal),
            delivery_fee: Number(o.delivery_fee),
            delivery: Number(o.delivery_fee),
            total: Number(o.total),
            status: o.status,
            created_at: new Date(o.created_at).toISOString(),
            date: new Date(o.created_at).toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' }),
            items: itemsByOrder.get(o.id) || []
        }));
    }

    const stored = await storeGet(ordersKey(user.email));
    return Array.isArray(stored) ? stored : [];
}

// ---------- Mensajes de contacto ----------
export async function saveContactMessage({ user = null, name, email, message, ipHash = '' }) {
    const record = {
        id: `MSG-${String(Date.now()).slice(-6)}`,
        user_id: user?.id || null,
        name,
        email,
        message,
        ip_hash: ipHash,
        created_at: new Date().toISOString()
    };

    if (isPostgresConfigured()) {
        await runWithRlsContext({ userId: user?.id || '', role: user?.role || 'system' }, (sql) => [
            sql`
                INSERT INTO contact_messages (user_id, name, email, message, ip_hash)
                VALUES (${record.user_id ? record.user_id : null}::uuid, ${name}, ${email}, ${message}, ${ipHash})
            `
        ]);
        return record;
    }

    const list = (await storeGet(CONTACT_MESSAGES_KEY)) || [];
    list.unshift(record);
    await storeSet(CONTACT_MESSAGES_KEY, list.slice(0, 100), DATA_TTL_SECONDS);
    return record;
}

// ---------- Operaciones administrativas (solo rol admin) ----------
export async function getAllOrdersForAdmin(limit = 50) {
    if (isPostgresConfigured()) {
        const [rows] = await runWithRlsContext({ userId: '', role: 'admin' }, (sql) => [
            sql`
                SELECT o.id, o.user_id, u.email AS customer_email, o.mode, o.address, o.subtotal, o.delivery_fee, o.total, o.status, o.created_at
                FROM orders o
                LEFT JOIN users u ON u.id = o.user_id
                ORDER BY o.created_at DESC
                LIMIT ${limit}
            `
        ]);
        return rows || [];
    }
    const list = (await storeGet(ADMIN_ORDERS_INDEX_KEY)) || [];
    return Array.isArray(list) ? list.slice(0, limit) : [];
}

export async function updateOrderStatusForAdmin(orderId, status) {
    if (!VALID_ORDER_STATUSES.has(status)) {
        return { ok: false, error: 'Estado de pedido no permitido.' };
    }
    const cleanId = sanitizeText(orderId, { maxLength: 24 });

    if (isPostgresConfigured()) {
        const [rows] = await runWithRlsContext({ userId: '', role: 'admin' }, (sql) => [
            sql`
                UPDATE orders
                SET status = ${status}
                WHERE id = ${cleanId}
                RETURNING id, status, user_id
            `
        ]);
        if (!rows?.[0]) return { ok: false, notFound: true, error: 'Pedido no encontrado.' };
        return { ok: true, order: rows[0] };
    }

    const adminList = (await storeGet(ADMIN_ORDERS_INDEX_KEY)) || [];
    const target = adminList.find(o => o.id === cleanId);
    if (!target) return { ok: false, notFound: true, error: 'Pedido no encontrado.' };
    target.status = status;
    await storeSet(ADMIN_ORDERS_INDEX_KEY, adminList, DATA_TTL_SECONDS);

    if (target.customer_email) {
        const userOrders = (await storeGet(ordersKey(target.customer_email))) || [];
        const uo = userOrders.find(o => o.id === cleanId);
        if (uo) {
            uo.status = status;
            await storeSet(ordersKey(target.customer_email), userOrders, DATA_TTL_SECONDS);
        }
    }
    return { ok: true, order: { id: target.id, status: target.status, user_id: target.user_id } };
}
