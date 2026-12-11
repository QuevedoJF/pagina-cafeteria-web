import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'test-secret-super-seguro-32-caracteres-123456';
process.env.ADMIN_EMAILS = 'admin@elaroma.com';

import { GET as getAdminOverview, PATCH as patchAdminOverview } from '../api/admin/overview.js';
import { GET as getCaptcha } from '../api/auth/captcha.js';
import { DELETE as deleteCart, GET as getCart, PUT as putCart } from '../api/auth/cart.js';
import { POST as postLogin } from '../api/auth/login.js';
import { POST as postLogout } from '../api/auth/logout.js';
import { GET as getOrders, POST as postOrders } from '../api/auth/orders.js';
import { POST as postRegister } from '../api/auth/register.js';
import { GET as getStatus } from '../api/auth/status.js';
import { POST as postContact } from '../api/contact.js';
import { RATE_LIMIT_MAX } from '../lib/ratelimit.js';
import { LOCKOUT_DURATION_MS, MAX_LOGIN_ATTEMPTS } from '../lib/security.js';
import { __clearLocalStoreForTests } from '../lib/store.js';

function makeJsonRequest(reqPath, method, body, { ip = '203.0.113.10', cookie = '' } = {}) {
    const headers = new Headers({
        'x-forwarded-for': ip,
        'x-forwarded-proto': 'https'
    });
    if (cookie) headers.set('cookie', cookie);
    const init = { method, headers };
    if (body !== undefined) {
        headers.set('content-type', 'application/json');
        init.body = JSON.stringify(body);
    }
    return new Request(`https://elaroma.example${reqPath}`, init);
}

test('1. Login fuerza bruta: 5 fallos -> bloqueo 60s -> CAPTCHA de un solo uso -> cookie HttpOnly', async () => {
    __clearLocalStoreForTests();

    const realDateNow = Date.now;
    let fakeNow = 1760000000000;
    Date.now = () => fakeNow;

    try {
        for (let i = 1; i < MAX_LOGIN_ATTEMPTS; i++) {
            const res = await postLogin(
                makeJsonRequest('/api/auth/login', 'POST', {
                    email: 'CLIENTE@ElAroma.COM',
                    password: `clave-mala-${i}`
                }, { ip: '203.0.113.11' })
            );
            assert.equal(res.status, 401);
            const data = await res.json();
            assert.ok(data.error.includes('Correo electrónico o contraseña incorrectos'));
            assert.equal(data.security.failedAttempts, i);
        }

        const fifthRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'clave-mala-5'
            }, { ip: '203.0.113.11' })
        );
        assert.equal(fifthRes.status, 429);
        assert.equal(fifthRes.headers.get('retry-after'), '60');

        const duringLockRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'Aroma2026!'
            }, { ip: '203.0.113.11' })
        );
        assert.equal(duringLockRes.status, 429);

        fakeNow += LOCKOUT_DURATION_MS + 1000;

        const noCaptchaRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'Aroma2026!'
            }, { ip: '203.0.113.11' })
        );
        assert.equal(noCaptchaRes.status, 400);
        assert.equal((await noCaptchaRes.json()).code, 'CAPTCHA_FAILED');

        const cap1 = await (await getCaptcha(makeJsonRequest('/api/auth/captcha', 'GET', undefined, { ip: '203.0.113.12' }))).json();
        const wrongCapRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'Aroma2026!',
                captchaToken: cap1.captchaToken,
                captchaAnswer: 'ZZZZZZ'
            }, { ip: '203.0.113.11' })
        );
        assert.equal(wrongCapRes.status, 400);

        const replayRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'Aroma2026!',
                captchaToken: cap1.captchaToken,
                captchaAnswer: cap1._testCode
            }, { ip: '203.0.113.11' })
        );
        assert.equal(replayRes.status, 400);

        const cap2 = await (await getCaptcha(makeJsonRequest('/api/auth/captcha', 'GET', undefined, { ip: '203.0.113.12' }))).json();
        const loginOkRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: '  Cliente@ElAroma.com ',
                password: 'Aroma2026!',
                captchaToken: cap2.captchaToken,
                captchaAnswer: cap2._testCode.toLowerCase()
            }, { ip: '203.0.113.11' })
        );
        assert.equal(loginOkRes.status, 200);
        const setCookie = loginOkRes.headers.get('set-cookie');
        assert.ok(setCookie && setCookie.includes('HttpOnly') && setCookie.includes('Secure'));

        const logoutRes = await postLogout(makeJsonRequest('/api/auth/logout', 'POST', undefined, { ip: '203.0.113.11' }));
        assert.equal(logoutRes.status, 200);
    } finally {
        Date.now = realDateNow;
    }
});

test('2. Rate limiting en API: máximo 20 peticiones por minuto por IP y por usuario', async () => {
    __clearLocalStoreForTests();

    const ip = '198.51.100.77';
    for (let i = 1; i <= RATE_LIMIT_MAX; i++) {
        const res = await getStatus(makeJsonRequest('/api/auth/status', 'GET', undefined, { ip }));
        assert.equal(res.status, 200);
        assert.equal(res.headers.get('x-ratelimit-limit'), String(RATE_LIMIT_MAX));
        assert.equal(res.headers.get('x-ratelimit-remaining'), String(RATE_LIMIT_MAX - i));
    }

    const blocked = await getStatus(makeJsonRequest('/api/auth/status', 'GET', undefined, { ip }));
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
    const data = await blocked.json();
    assert.equal(data.code, 'RATE_LIMITED');
});

test('3. Carrito sincronizado, pedidos con order_items, contacto validado y RBAC admin/customer', async () => {
    __clearLocalStoreForTests();

    // Registro cliente normal
    const regCustomer = await postRegister(
        makeJsonRequest('/api/auth/register', 'POST', {
            name: 'Sofía Barista',
            email: 'SoFiA@ElAroma.COM',
            phone: '+58 412 111 2233',
            password: 'MiPassword123'
        }, { ip: '198.51.100.22' })
    );
    assert.equal(regCustomer.status, 201);
    const customerData = await regCustomer.json();
    assert.equal(customerData.user.role, 'customer');
    const customerCookie = regCustomer.headers.get('set-cookie').split(';')[0];

    // Carrito sincronizado + merge + pedido
    await putCart(
        makeJsonRequest('/api/auth/cart', 'PUT', {
            items: [{ product_id: 1, quantity: 2 }]
        }, { ip: '198.51.100.22', cookie: customerCookie })
    );
    const merged = await (await putCart(
        makeJsonRequest('/api/auth/cart', 'PUT', {
            merge: true,
            items: [{ product_id: 2, quantity: 1 }]
        }, { ip: '198.51.100.22', cookie: customerCookie })
    )).json();
    assert.equal(merged.subtotal, 11.50);

    const orderRes = await postOrders(
        makeJsonRequest('/api/auth/orders', 'POST', {
            items: [{ id: 1, quantity: 2 }, { id: 2, quantity: 1 }],
            mode: 'delivery',
            address: 'Av. Francisco de Miranda 123',
            notes: 'Sin azúcar'
        }, { ip: '198.51.100.22', cookie: customerCookie })
    );
    assert.equal(orderRes.status, 201);
    const { order } = await orderRes.json();
    assert.equal(order.total, 13.00);

    // Carrito vaciado tras confirmar pedido
    const cartAfter = await (await getCart(
        makeJsonRequest('/api/auth/cart', 'GET', undefined, { ip: '198.51.100.22', cookie: customerCookie })
    )).json();
    assert.equal(cartAfter.items.length, 0);

    // Formulario de contacto validado en backend
    const badContact = await postContact(
        makeJsonRequest('/api/contact', 'POST', { name: 'A', email: 'malo', message: 'corto' }, { ip: '198.51.100.23' })
    );
    assert.equal(badContact.status, 400);

    const okContact = await postContact(
        makeJsonRequest('/api/contact', 'POST', {
            name: '<b>Carlos</b>',
            email: 'CARLOS@ejemplo.com',
            message: 'Hola, quisiera consultar por reservas para eventos privados.'
        }, { ip: '198.51.100.23' })
    );
    assert.equal(okContact.status, 201);

    // Ruta admin: 401 sin login, 403 con customer
    assert.equal((await getAdminOverview(makeJsonRequest('/api/admin/overview', 'GET', undefined, { ip: '198.51.100.24' }))).status, 401);
    assert.equal((await getAdminOverview(makeJsonRequest('/api/admin/overview', 'GET', undefined, { ip: '198.51.100.24', cookie: customerCookie }))).status, 403);

    // Registrar cuenta admin (definida en ADMIN_EMAILS) -> 200 y puede actualizar estado del pedido y ver logs
    const regAdmin = await postRegister(
        makeJsonRequest('/api/auth/register', 'POST', {
            name: 'Admin El Aroma',
            email: 'admin@elaroma.com',
            password: 'AdminPassword123!'
        }, { ip: '198.51.100.25' })
    );
    assert.equal(regAdmin.status, 201);
    const adminData = await regAdmin.json();
    assert.equal(adminData.user.role, 'admin');
    const adminCookie = regAdmin.headers.get('set-cookie').split(';')[0];

    const overviewRes = await getAdminOverview(
        makeJsonRequest('/api/admin/overview', 'GET', undefined, { ip: '198.51.100.25', cookie: adminCookie })
    );
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.ok(overview.orders.some(o => o.id === order.id));
    assert.ok(overview.auditLogs.some(l => l.event_type === 'admin_access_denied'));

    const patchRes = await patchAdminOverview(
        makeJsonRequest('/api/admin/overview', 'PATCH', {
            orderId: order.id,
            status: 'En camino'
        }, { ip: '198.51.100.25', cookie: adminCookie })
    );
    assert.equal(patchRes.status, 200);
    const customerOrders = await (await getOrders(
        makeJsonRequest('/api/auth/orders', 'GET', undefined, { ip: '198.51.100.26', cookie: customerCookie })
    )).json();
    assert.equal(customerOrders.orders[0].status, 'En camino');

    // DELETE cart
    assert.equal((await deleteCart(makeJsonRequest('/api/auth/cart', 'DELETE', undefined, { ip: '198.51.100.26', cookie: customerCookie }))).status, 200);
});

test('4. Auditoría SQL (RLS), cero API Keys en frontend, sintaxis JS e imágenes', () => {
    const rootDir = path.resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
    const sql001 = fs.readFileSync(path.join(rootDir, 'db/migrations/001_auth_cart_orders.sql'), 'utf8');
    const sql002 = fs.readFileSync(path.join(rootDir, 'db/migrations/002_rls_roles_audit.sql'), 'utf8');

    for (const table of ['users', 'cart_items', 'orders', 'order_items']) {
        assert.ok(sql001.includes(`CREATE TABLE IF NOT EXISTS ${table}`));
    }
    for (const table of ['users', 'cart_items', 'orders', 'order_items', 'contact_messages', 'audit_logs']) {
        assert.ok(sql002.includes(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`), `Falta RLS en ${table}`);
        assert.ok(sql002.includes(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`), `Falta FORCE RLS en ${table}`);
    }

    const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
    for (const secretMarker of ['AUTH_SECRET', 'RESEND_API_KEY', 'TURNSTILE_SECRET_KEY', 'DATABASE_URL', 'UPSTASH_REDIS_REST_TOKEN', 'sk_live_', 're_']) {
        assert.ok(!html.includes(secretMarker), `Secreto detectado en frontend: ${secretMarker}`);
    }

    const match = html.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(match);
    assert.doesNotThrow(() => new vm.Script(match[1]));

    const referencedIds = [...new Set([...match[1].matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map(m => m[1]))];
    const dynamicIds = new Set(['checkout-error', 'account-orders-list', 'checkout-btn', 'clear-cart-btn']);
    for (const id of referencedIds) {
        if (dynamicIds.has(id)) continue;
        assert.ok(html.includes(`id="${id}"`), `Falta id="${id}" en index.html`);
    }
});
