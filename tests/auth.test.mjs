import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'test-secret-super-seguro-32-caracteres-123456';

import { GET as getCaptcha } from '../api/auth/captcha.js';
import { POST as postLogin } from '../api/auth/login.js';
import { POST as postLogout } from '../api/auth/logout.js';
import { GET as getOrders, POST as postOrders } from '../api/auth/orders.js';
import { POST as postRegister } from '../api/auth/register.js';
import { GET as getStatus } from '../api/auth/status.js';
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

test('Flujo completo: 5 intentos fallidos -> bloqueo 60s -> CAPTCHA obligatorio de un solo uso -> login con cookie HttpOnly', async () => {
    __clearLocalStoreForTests();

    const realDateNow = Date.now;
    let fakeNow = 1760000000000;
    Date.now = () => fakeNow;

    try {
        // 1. Estado inicial
        const initialRes = await getStatus(makeJsonRequest('/api/auth/status', 'GET'));
        assert.equal(initialRes.status, 200);
        const initialData = await initialRes.json();
        assert.equal(initialData.authenticated, false);
        assert.equal(initialData.security.failedAttempts, 0);
        assert.equal(initialData.security.isLocked, false);
        assert.equal(initialData.security.captchaRequired, false);

        // 2. Intentos fallidos 1..4
        for (let i = 1; i < MAX_LOGIN_ATTEMPTS; i++) {
            const res = await postLogin(
                makeJsonRequest('/api/auth/login', 'POST', {
                    email: 'cliente@elaroma.com',
                    password: `clave-mala-${i}`
                })
            );
            assert.equal(res.status, 401);
            const data = await res.json();
            assert.equal(data.code, 'INVALID_CREDENTIALS');
            assert.equal(data.security.failedAttempts, i);
            assert.equal(data.security.isLocked, false);
            assert.equal(data.security.captchaRequired, false);
        }

        // 3. Intento fallido #5 -> bloqueo 60s + captchaRequired
        const fifthRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'clave-mala-5'
            })
        );
        assert.equal(fifthRes.status, 429);
        assert.equal(fifthRes.headers.get('retry-after'), '60');
        const fifthData = await fifthRes.json();
        assert.equal(fifthData.code, 'LOCKED');
        assert.equal(fifthData.security.failedAttempts, 5);
        assert.equal(fifthData.security.isLocked, true);
        assert.equal(fifthData.security.captchaRequired, true);

        // 4. Durante el bloqueo, ni las credenciales válidas pasan
        const duringLockRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'Aroma2026!'
            })
        );
        assert.equal(duringLockRes.status, 429);
        assert.equal(duringLockRes.headers.get('set-cookie'), null);

        // 5. Avanzar reloj 61 segundos -> desbloqueado pero exige CAPTCHA
        fakeNow += LOCKOUT_DURATION_MS + 1000;
        const afterLockStatusRes = await getStatus(makeJsonRequest('/api/auth/status?email=cliente@elaroma.com', 'GET'));
        const afterLockStatus = await afterLockStatusRes.json();
        assert.equal(afterLockStatus.security.isLocked, false);
        assert.equal(afterLockStatus.security.captchaRequired, true);

        // Sin CAPTCHA debe fallar con 400
        const noCaptchaRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'Aroma2026!'
            })
        );
        assert.equal(noCaptchaRes.status, 400);
        const noCaptchaData = await noCaptchaRes.json();
        assert.equal(noCaptchaData.code, 'CAPTCHA_FAILED');

        // Solicitar CAPTCHA del servidor y probar fallo + anti-replay
        const cap1Res = await getCaptcha();
        assert.equal(cap1Res.status, 200);
        const cap1 = await cap1Res.json();
        assert.ok(cap1.captchaToken);
        assert.ok(cap1.svg.startsWith('<svg'));
        assert.equal(cap1._testCode.length, 6);

        const wrongCapRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'Aroma2026!',
                captchaToken: cap1.captchaToken,
                captchaAnswer: 'ZZZZZZ'
            })
        );
        assert.equal(wrongCapRes.status, 400);

        // Reutilizar el mismo token ahora con el código correcto debe rechazarse (un solo uso)
        const replayRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'Aroma2026!',
                captchaToken: cap1.captchaToken,
                captchaAnswer: cap1._testCode
            })
        );
        assert.equal(replayRes.status, 400);

        // Nuevo CAPTCHA + respuesta correcta (minúsculas) + credenciales válidas -> 200 + Cookie HttpOnly
        const cap2Res = await getCaptcha();
        const cap2 = await cap2Res.json();
        const loginOkRes = await postLogin(
            makeJsonRequest('/api/auth/login', 'POST', {
                email: 'cliente@elaroma.com',
                password: 'Aroma2026!',
                captchaToken: cap2.captchaToken,
                captchaAnswer: cap2._testCode.toLowerCase()
            })
        );
        assert.equal(loginOkRes.status, 200);
        const setCookie = loginOkRes.headers.get('set-cookie');
        assert.ok(setCookie && setCookie.includes('elaroma_session='));
        assert.ok(setCookie.includes('HttpOnly'));
        assert.ok(setCookie.includes('Secure'));

        const loginOkData = await loginOkRes.json();
        assert.equal(loginOkData.authenticated, true);
        assert.equal(loginOkData.user.email, 'cliente@elaroma.com');
        assert.equal(loginOkData.security.failedAttempts, 0);
        assert.equal(loginOkData.security.captchaRequired, false);

        // Verificar que /api/auth/status autentica con la cookie
        const sessionCookiePair = setCookie.split(';')[0];
        const authedStatusRes = await getStatus(
            makeJsonRequest('/api/auth/status', 'GET', undefined, { cookie: sessionCookiePair })
        );
        const authedStatus = await authedStatusRes.json();
        assert.equal(authedStatus.authenticated, true);
        assert.equal(authedStatus.user.email, 'cliente@elaroma.com');

        // Logout limpia la cookie
        const logoutRes = await postLogout(makeJsonRequest('/api/auth/logout', 'POST'));
        assert.equal(logoutRes.status, 200);
        assert.ok(logoutRes.headers.get('set-cookie').includes('Max-Age=0'));
    } finally {
        Date.now = realDateNow;
    }
});

test('Registro (mín. 8 caracteres + teléfono), rechazo de duplicados y pedidos autenticados en servidor', async () => {
    __clearLocalStoreForTests();

    // Contraseña corta (<8) rechazada
    const shortPassRes = await postRegister(
        makeJsonRequest('/api/auth/register', 'POST', {
            name: 'Sofía Barista',
            email: 'sofia@elaroma.com',
            password: '1234567'
        }, { ip: '198.51.100.22' })
    );
    assert.equal(shortPassRes.status, 400);

    // Registro válido
    const regRes = await postRegister(
        makeJsonRequest('/api/auth/register', 'POST', {
            name: 'Sofía Barista',
            email: 'sofia@elaroma.com',
            phone: '+58 412 111 2233',
            password: 'MiPassword123'
        }, { ip: '198.51.100.22' })
    );
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.equal(regData.authenticated, true);
    assert.equal(regData.user.phone, '+58 412 111 2233');
    const cookie = regRes.headers.get('set-cookie').split(';')[0];

    // Correo duplicado -> 409
    const dupRes = await postRegister(
        makeJsonRequest('/api/auth/register', 'POST', {
            name: 'Otra Sofía',
            email: 'sofia@elaroma.com',
            password: 'MiPassword123'
        }, { ip: '198.51.100.22' })
    );
    assert.equal(dupRes.status, 409);

    // Pedidos sin sesión -> 401
    const unauthOrders = await getOrders(makeJsonRequest('/api/auth/orders', 'GET'));
    assert.equal(unauthOrders.status, 401);

    // Delivery sin dirección -> 400
    const badOrder = await postOrders(
        makeJsonRequest('/api/auth/orders', 'POST', {
            items: [{ id: 1, quantity: 2 }],
            mode: 'delivery',
            address: 'abc'
        }, { cookie })
    );
    assert.equal(badOrder.status, 400);

    // Pedido válido con envío: 2 x $3.50 + $1.50 = $8.50 calculado en servidor
    const okOrderRes = await postOrders(
        makeJsonRequest('/api/auth/orders', 'POST', {
            items: [{ id: 1, quantity: 2 }],
            mode: 'delivery',
            address: 'Av. Francisco de Miranda 123',
            notes: 'Sin azúcar'
        }, { cookie })
    );
    assert.equal(okOrderRes.status, 201);
    const okOrder = await okOrderRes.json();
    assert.equal(okOrder.order.subtotal, 7.00);
    assert.equal(okOrder.order.delivery, 1.50);
    assert.equal(okOrder.order.total, 8.50);

    // Consultar historial de pedidos devuelve el pedido guardado
    const listRes = await getOrders(makeJsonRequest('/api/auth/orders', 'GET', undefined, { cookie }));
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.orders.length, 1);
    assert.equal(listData.orders[0].id, okOrder.order.id);
});

test('Frontend index.html: sintaxis JS válida, IDs de DOM presentes e imágenes existentes en disco', () => {
    const rootDir = path.resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
    const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

    const match = html.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(match, 'Debe existir etiqueta <script> en index.html');
    const scriptCode = match[1];
    assert.doesNotThrow(() => new vm.Script(scriptCode));

    const referencedIds = [...new Set([...scriptCode.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map(m => m[1]))];
    const dynamicIds = new Set(['checkout-error', 'account-orders-list']);
    for (const id of referencedIds) {
        if (dynamicIds.has(id)) continue;
        assert.ok(html.includes(`id="${id}"`), `Falta id="${id}" en index.html`);
    }

    // Verificar todas las rutas de imágenes referenciadas en HTML y JS
    const imgPaths = [...new Set([...html.matchAll(/img\/[a-zA-Z0-9._-]+/g)].map(m => m[0]))];
    assert.ok(imgPaths.length >= 15, 'Debe haber imágenes de menú, galería y secciones');
    for (const rel of imgPaths) {
        assert.ok(fs.existsSync(path.join(rootDir, rel)), `Imagen faltante en disco: ${rel}`);
    }
});
