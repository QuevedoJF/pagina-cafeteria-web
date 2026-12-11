import { metric } from '@vercel/functions';
import { getRecentAuditLogs, handleApiError, logAuditEvent } from '../../lib/audit.js';
import { attachRateLimitHeaders, checkRateLimit } from '../../lib/ratelimit.js';
import { jsonNoStore, requireRole } from '../../lib/security.js';
import { getAllOrdersForAdmin, updateOrderStatusForAdmin } from '../../lib/users.js';

export async function GET(request) {
    const auth = requireRole(request, 'admin');
    if (!auth.ok) {
        if (auth.forbidden) {
            await logAuditEvent({
                eventType: 'admin_access_denied',
                severity: 'security',
                request,
                user: auth.user,
                route: '/api/admin/overview',
                notifyEmail: true
            });
        }
        return auth.response;
    }

    const rl = await checkRateLimit(request, { route: 'admin.overview', user: auth.user });
    if (!rl.allowed) return rl.response;

    try {
        const [orders, auditLogs] = await Promise.all([
            getAllOrdersForAdmin(50),
            getRecentAuditLogs(50)
        ]);
        return attachRateLimitHeaders(jsonNoStore({ orders, auditLogs }), rl.headers);
    } catch (error) {
        return handleApiError({
            route: '/api/admin/overview',
            error,
            request,
            user: auth.user,
            publicMessage: 'No se pudo cargar el panel administrativo.'
        });
    }
}

export async function PATCH(request) {
    const auth = requireRole(request, 'admin');
    if (!auth.ok) {
        if (auth.forbidden) {
            await logAuditEvent({
                eventType: 'admin_mutation_denied',
                severity: 'security',
                request,
                user: auth.user,
                route: '/api/admin/overview',
                notifyEmail: true
            });
        }
        return auth.response;
    }

    const rl = await checkRateLimit(request, { route: 'admin.overview', user: auth.user });
    if (!rl.allowed) return rl.response;

    try {
        let body;
        try {
            body = await request.json();
        } catch {
            return attachRateLimitHeaders(
                jsonNoStore({ error: 'Solicitud inválida.' }, { status: 400 }),
                rl.headers
            );
        }

        const result = await updateOrderStatusForAdmin(body?.orderId, body?.status);
        if (!result.ok) {
            return attachRateLimitHeaders(
                jsonNoStore({ error: result.error }, { status: result.notFound ? 404 : 400 }),
                rl.headers
            );
        }

        metric('admin.order_status_updated', 1, { status: result.order.status });
        await logAuditEvent({
            eventType: 'order_status_updated',
            severity: 'info',
            request,
            user: auth.user,
            route: '/api/admin/overview',
            details: { orderId: result.order.id, status: result.order.status }
        });

        return attachRateLimitHeaders(jsonNoStore({ order: result.order }), rl.headers);
    } catch (error) {
        return handleApiError({
            route: '/api/admin/overview',
            error,
            request,
            user: auth.user,
            publicMessage: 'No se pudo actualizar el estado del pedido.'
        });
    }
}
