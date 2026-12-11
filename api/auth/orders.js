import { metric } from '@vercel/functions';
import { handleApiError, logAuditEvent } from '../../lib/audit.js';
import { attachRateLimitHeaders, checkRateLimit } from '../../lib/ratelimit.js';
import { jsonNoStore, requireAuth } from '../../lib/security.js';
import { createOrderWithItems, getUserOrdersWithItems } from '../../lib/users.js';

export async function GET(request) {
    const auth = requireAuth(request);
    if (!auth.ok) return auth.response;

    const rl = await checkRateLimit(request, { route: 'auth.orders', user: auth.user });
    if (!rl.allowed) {
        await logAuditEvent({
            eventType: 'rate_limit_exceeded',
            severity: 'security',
            request,
            user: auth.user,
            route: '/api/auth/orders'
        });
        return rl.response;
    }

    try {
        const orders = await getUserOrdersWithItems(auth.user);
        return attachRateLimitHeaders(jsonNoStore({ orders }), rl.headers);
    } catch (error) {
        return handleApiError({
            route: '/api/auth/orders',
            error,
            request,
            user: auth.user,
            publicMessage: 'No se pudieron cargar tus pedidos.'
        });
    }
}

export async function POST(request) {
    const startedAt = performance.now();
    const auth = requireAuth(request);
    if (!auth.ok) {
        metric('orders.created', 1, { outcome: 'unauthorized' });
        return auth.response;
    }

    const rl = await checkRateLimit(request, { route: 'auth.orders', user: auth.user });
    if (!rl.allowed) {
        await logAuditEvent({
            eventType: 'rate_limit_exceeded',
            severity: 'security',
            request,
            user: auth.user,
            route: '/api/auth/orders',
            notifyEmail: true
        });
        return rl.response;
    }

    try {
        let body;
        try {
            body = await request.json();
        } catch {
            metric('orders.created', 1, { outcome: 'bad_request' });
            return attachRateLimitHeaders(
                jsonNoStore({ error: 'Solicitud inválida.' }, { status: 400 }),
                rl.headers
            );
        }

        const result = await createOrderWithItems({
            user: auth.user,
            rawItems: body?.items,
            mode: body?.mode,
            address: body?.address,
            notes: body?.notes
        });

        if (!result.ok) {
            metric('orders.created', 1, { outcome: 'validation_error' });
            return attachRateLimitHeaders(
                jsonNoStore({ error: result.error }, { status: result.status || 400 }),
                rl.headers
            );
        }

        metric('orders.created', 1, { outcome: 'success', mode: result.order.mode });
        await logAuditEvent({
            eventType: 'order_created',
            severity: 'info',
            request,
            user: auth.user,
            route: '/api/auth/orders',
            details: {
                orderId: result.order.id,
                total: result.order.total,
                mode: result.order.mode,
                itemCount: result.order.items.length
            }
        });

        return attachRateLimitHeaders(jsonNoStore({ order: result.order }, { status: 201 }), rl.headers);
    } catch (error) {
        metric('orders.created', 1, { outcome: 'error' });
        return handleApiError({
            route: '/api/auth/orders',
            error,
            request,
            user: auth.user,
            publicMessage: 'No se pudo registrar tu pedido en este momento. Inténtalo nuevamente.'
        });
    } finally {
        metric('orders.duration_ms', performance.now() - startedAt);
    }
}
