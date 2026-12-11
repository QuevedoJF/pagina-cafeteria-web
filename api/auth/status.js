import { handleApiError, logAuditEvent } from '../../lib/audit.js';
import { getCaptchaConfig } from '../../lib/captcha.js';
import { isPostgresConfigured } from '../../lib/db.js';
import { attachRateLimitHeaders, checkRateLimit } from '../../lib/ratelimit.js';
import {
    formatPublicSecurity,
    getClientIp,
    getLoginSecurityState,
    getSessionFromRequest,
    jsonNoStore
} from '../../lib/security.js';
import { getStoreBackendName } from '../../lib/store.js';
import { sanitizeEmail } from '../../lib/validation.js';

export async function GET(request) {
    const user = getSessionFromRequest(request);
    const rl = await checkRateLimit(request, { route: 'auth.status', user });
    if (!rl.allowed) {
        await logAuditEvent({
            eventType: 'rate_limit_exceeded',
            severity: 'security',
            request,
            user,
            route: '/api/auth/status'
        });
        return rl.response;
    }

    try {
        const url = new URL(request.url);
        const email = sanitizeEmail(url.searchParams.get('email') || '');
        const ip = getClientIp(request);

        const securityState = await getLoginSecurityState(ip, email);
        const captcha = getCaptchaConfig();

        return attachRateLimitHeaders(
            jsonNoStore({
                authenticated: Boolean(user),
                user: user || null,
                security: formatPublicSecurity(securityState),
                captchaMode: captcha.mode,
                turnstileSiteKey: captcha.siteKey,
                storageBackend: getStoreBackendName(),
                databaseBackend: isPostgresConfigured() ? 'postgres-neon' : getStoreBackendName()
            }),
            rl.headers
        );
    } catch (error) {
        return handleApiError({
            route: '/api/auth/status',
            error,
            request,
            user,
            publicMessage: 'No se pudo consultar el estado de tu sesión.'
        });
    }
}
