import { metric } from '@vercel/functions';
import { handleApiError, logAuditEvent } from '../../lib/audit.js';
import { attachRateLimitHeaders, checkRateLimit } from '../../lib/ratelimit.js';
import { jsonNoStore, requireAuth } from '../../lib/security.js';
import { clearUserCart, getUserCart, mergeUserCart, setUserCart } from '../../lib/users.js';

export async function GET(request) {
    const auth = requireAuth(request);
    if (!auth.ok) return auth.response;

    const rl = await checkRateLimit(request, { route: 'auth.cart', user: auth.user });
    if (!rl.allowed) {
        await logAuditEvent({
            eventType: 'rate_limit_exceeded',
            severity: 'security',
            request,
            user: auth.user,
            route: '/api/auth/cart'
        });
        return rl.response;
    }

    try {
        const items = await getUserCart(auth.user);
        const subtotal = Number(items.reduce((sum, i) => sum + i.line_subtotal, 0).toFixed(2));
        return attachRateLimitHeaders(jsonNoStore({ items, subtotal }), rl.headers);
    } catch (error) {
        return handleApiError({
            route: '/api/auth/cart',
            error,
            request,
            user: auth.user,
            publicMessage: 'No se pudo cargar tu carrito.'
        });
    }
}

export async function PUT(request) {
    const startedAt = performance.now();
    const auth = requireAuth(request);
    if (!auth.ok) return auth.response;

    const rl = await checkRateLimit(request, { route: 'auth.cart', user: auth.user });
    if (!rl.allowed) {
        await logAuditEvent({
            eventType: 'rate_limit_exceeded',
            severity: 'security',
            request,
            user: auth.user,
            route: '/api/auth/cart'
        });
        return rl.response;
    }

    try {
        let body;
        try {
            body = await request.json();
        } catch {
            metric('cart.sync', 1, { outcome: 'bad_request' });
            return attachRateLimitHeaders(
                jsonNoStore({ error: 'Solicitud inválida.' }, { status: 400 }),
                rl.headers
            );
        }

        const rawItems = Array.isArray(body?.items) ? body.items : [];
        const shouldMerge = Boolean(body?.merge);

        const items = shouldMerge
            ? await mergeUserCart(auth.user, rawItems)
            : await setUserCart(auth.user, rawItems);
        const subtotal = Number(items.reduce((sum, i) => sum + i.line_subtotal, 0).toFixed(2));

        metric('cart.sync', 1, { outcome: 'success', mode: shouldMerge ? 'merge' : 'replace' });
        return attachRateLimitHeaders(jsonNoStore({ items, subtotal }), rl.headers);
    } catch (error) {
        metric('cart.sync', 1, { outcome: 'error' });
        return handleApiError({
            route: '/api/auth/cart',
            error,
            request,
            user: auth.user,
            publicMessage: 'No se pudo sincronizar tu carrito.'
        });
    } finally {
        metric('cart.sync.duration_ms', performance.now() - startedAt);
    }
}

export async function DELETE(request) {
    const auth = requireAuth(request);
    if (!auth.ok) return auth.response;

    const rl = await checkRateLimit(request, { route: 'auth.cart', user: auth.user });
    if (!rl.allowed) return rl.response;

    try {
        await clearUserCart(auth.user);
        metric('cart.cleared', 1, { outcome: 'success' });
        await logAuditEvent({
            eventType: 'cart_cleared',
            severity: 'info',
            request,
            user: auth.user,
            route: '/api/auth/cart'
        });
        return attachRateLimitHeaders(jsonNoStore({ items: [], subtotal: 0 }), rl.headers);
    } catch (error) {
        return handleApiError({
            route: '/api/auth/cart',
            error,
            request,
            user: auth.user,
            publicMessage: 'No se pudo vaciar tu carrito.'
        });
    }
}
