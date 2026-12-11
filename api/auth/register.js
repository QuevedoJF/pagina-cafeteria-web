import { metric } from '@vercel/functions';
import { handleApiError, logAuditEvent } from '../../lib/audit.js';
import { attachRateLimitHeaders, checkRateLimit } from '../../lib/ratelimit.js';
import {
    buildSessionCookie,
    clearLoginSecurityState,
    createSessionToken,
    formatPublicSecurity,
    getClientIp,
    getSessionFromRequest,
    jsonNoStore
} from '../../lib/security.js';
import { createUser } from '../../lib/users.js';
import { validateRegisterPayload } from '../../lib/validation.js';

export async function POST(request) {
    const startedAt = performance.now();
    const existingSession = getSessionFromRequest(request);

    const rl = await checkRateLimit(request, { route: 'auth.register', user: existingSession });
    if (!rl.allowed) {
        await logAuditEvent({
            eventType: 'rate_limit_exceeded',
            severity: 'security',
            request,
            user: existingSession,
            route: '/api/auth/register',
            notifyEmail: true
        });
        return rl.response;
    }

    try {
        let body;
        try {
            body = await request.json();
        } catch {
            metric('auth.register', 1, { outcome: 'bad_request' });
            return attachRateLimitHeaders(
                jsonNoStore({ error: 'Solicitud inválida.' }, { status: 400 }),
                rl.headers
            );
        }

        const validated = validateRegisterPayload(body);
        if (!validated.ok) {
            metric('auth.register', 1, { outcome: 'validation_error' });
            return attachRateLimitHeaders(
                jsonNoStore({ error: validated.error }, { status: 400 }),
                rl.headers
            );
        }

        const { name, email, phone, password } = validated.data;
        const result = await createUser({ name, email, phone, password });
        if (!result.ok) {
            metric('auth.register', 1, { outcome: 'duplicate_email' });
            return attachRateLimitHeaders(
                jsonNoStore({ error: result.error }, { status: 409 }),
                rl.headers
            );
        }

        const ip = getClientIp(request);
        await clearLoginSecurityState(ip, email);

        const token = createSessionToken(result.user);
        metric('auth.register', 1, { outcome: 'success' });
        await logAuditEvent({
            eventType: 'user_registered',
            severity: 'info',
            request,
            user: result.user,
            route: '/api/auth/register'
        });

        return attachRateLimitHeaders(
            jsonNoStore(
                {
                    authenticated: true,
                    user: result.user,
                    security: formatPublicSecurity({ failedAttempts: 0, lockUntil: 0, captchaRequired: false })
                },
                {
                    status: 201,
                    headers: { 'Set-Cookie': buildSessionCookie(token, request) }
                }
            ),
            rl.headers
        );
    } catch (error) {
        metric('auth.register', 1, { outcome: 'error' });
        return handleApiError({
            route: '/api/auth/register',
            error,
            request,
            user: existingSession,
            publicMessage: 'No se pudo crear la cuenta en este momento. Inténtalo de nuevo.'
        });
    } finally {
        metric('auth.register.duration_ms', performance.now() - startedAt);
    }
}
