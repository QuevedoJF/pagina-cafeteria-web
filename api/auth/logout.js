import { handleApiError, logAuditEvent } from '../../lib/audit.js';
import { attachRateLimitHeaders, checkRateLimit } from '../../lib/ratelimit.js';
import { buildClearSessionCookie, getSessionFromRequest, jsonNoStore } from '../../lib/security.js';

export async function POST(request) {
    const user = getSessionFromRequest(request);
    const rl = await checkRateLimit(request, { route: 'auth.logout', user });
    if (!rl.allowed) return rl.response;

    try {
        if (user) {
            await logAuditEvent({
                eventType: 'logout',
                severity: 'info',
                request,
                user,
                route: '/api/auth/logout'
            });
        }
        return attachRateLimitHeaders(
            jsonNoStore(
                { authenticated: false, user: null },
                {
                    status: 200,
                    headers: { 'Set-Cookie': buildClearSessionCookie(request) }
                }
            ),
            rl.headers
        );
    } catch (error) {
        return handleApiError({
            route: '/api/auth/logout',
            error,
            request,
            user,
            publicMessage: 'No se pudo cerrar la sesión.'
        });
    }
}
