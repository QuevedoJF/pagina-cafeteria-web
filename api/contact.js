import { metric } from '@vercel/functions';
import { handleApiError, logAuditEvent } from '../lib/audit.js';
import { attachRateLimitHeaders, checkRateLimit } from '../lib/ratelimit.js';
import { getClientIp, getSessionFromRequest, jsonNoStore, sha256Hex } from '../lib/security.js';
import { saveContactMessage } from '../lib/users.js';
import { validateContactPayload } from '../lib/validation.js';

export async function POST(request) {
    const startedAt = performance.now();
    const user = getSessionFromRequest(request);

    const rl = await checkRateLimit(request, { route: 'contact', user });
    if (!rl.allowed) {
        await logAuditEvent({
            eventType: 'rate_limit_exceeded',
            severity: 'security',
            request,
            user,
            route: '/api/contact',
            notifyEmail: true
        });
        return rl.response;
    }

    try {
        let body;
        try {
            body = await request.json();
        } catch {
            metric('contact.submitted', 1, { outcome: 'bad_request' });
            return attachRateLimitHeaders(
                jsonNoStore({ error: 'Solicitud inválida.' }, { status: 400 }),
                rl.headers
            );
        }

        const validated = validateContactPayload(body);
        if (!validated.ok) {
            metric('contact.submitted', 1, { outcome: 'validation_error' });
            return attachRateLimitHeaders(
                jsonNoStore({ error: validated.error }, { status: 400 }),
                rl.headers
            );
        }

        const ipHash = sha256Hex(getClientIp(request));
        const saved = await saveContactMessage({
            user,
            ...validated.data,
            ipHash
        });

        metric('contact.submitted', 1, { outcome: 'success' });
        await logAuditEvent({
            eventType: 'contact_message_created',
            severity: 'info',
            request,
            user,
            actorEmail: validated.data.email,
            route: '/api/contact',
            details: { messageId: saved.id }
        });

        return attachRateLimitHeaders(
            jsonNoStore(
                { ok: true, id: saved.id, message: '¡Mensaje recibido! Te responderemos pronto.' },
                { status: 201 }
            ),
            rl.headers
        );
    } catch (error) {
        metric('contact.submitted', 1, { outcome: 'error' });
        return handleApiError({
            route: '/api/contact',
            error,
            request,
            user,
            publicMessage: 'No se pudo enviar tu mensaje en este momento. Inténtalo de nuevo.'
        });
    } finally {
        metric('contact.duration_ms', performance.now() - startedAt);
    }
}
