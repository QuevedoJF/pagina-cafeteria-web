import { handleApiError, logAuditEvent } from '../../lib/audit.js';
import { createSvgCaptcha, getCaptchaConfig } from '../../lib/captcha.js';
import { attachRateLimitHeaders, checkRateLimit } from '../../lib/ratelimit.js';
import { getSessionFromRequest, jsonNoStore } from '../../lib/security.js';

export async function GET(request) {
    const user = getSessionFromRequest(request);
    const rl = await checkRateLimit(request, { route: 'auth.captcha', user });
    if (!rl.allowed) {
        await logAuditEvent({
            eventType: 'rate_limit_exceeded',
            severity: 'security',
            request,
            user,
            route: '/api/auth/captcha'
        });
        return rl.response;
    }

    try {
        const config = getCaptchaConfig();
        if (config.mode === 'turnstile') {
            return attachRateLimitHeaders(
                jsonNoStore({ mode: 'turnstile', siteKey: config.siteKey }),
                rl.headers
            );
        }

        const challenge = await createSvgCaptcha();
        return attachRateLimitHeaders(
            jsonNoStore({ mode: 'svg', ...challenge }),
            rl.headers
        );
    } catch (error) {
        return handleApiError({
            route: '/api/auth/captcha',
            error,
            request,
            user,
            publicMessage: 'No se pudo generar el código de verificación.'
        });
    }
}
