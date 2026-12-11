import { metric } from '@vercel/functions';
import {
    buildSessionCookie,
    clearLoginSecurityState,
    createSessionToken,
    formatPublicSecurity,
    getClientIp,
    jsonNoStore
} from '../../lib/security.js';
import { createUser } from '../../lib/users.js';

export async function POST(request) {
    const startedAt = performance.now();

    try {
        let body;
        try {
            body = await request.json();
        } catch {
            metric('auth.register', 1, { outcome: 'bad_request' });
            return jsonNoStore({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
        }

        const name = String(body?.name || '').trim();
        const email = String(body?.email || '').trim().toLowerCase();
        const phone = String(body?.phone || '').trim();
        const password = String(body?.password || '');

        if (name.length < 2) {
            metric('auth.register', 1, { outcome: 'validation_error' });
            return jsonNoStore({ error: 'Escribe tu nombre completo (mínimo 2 caracteres).' }, { status: 400 });
        }
        if (name.length > 80) {
            metric('auth.register', 1, { outcome: 'validation_error' });
            return jsonNoStore({ error: 'El nombre es demasiado largo (máximo 80 caracteres).' }, { status: 400 });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
            metric('auth.register', 1, { outcome: 'validation_error' });
            return jsonNoStore({ error: 'Ingresa un correo electrónico válido.' }, { status: 400 });
        }
        if (password.length < 8) {
            metric('auth.register', 1, { outcome: 'validation_error' });
            return jsonNoStore({ error: 'La contraseña debe tener al menos 8 caracteres.' }, { status: 400 });
        }

        const result = await createUser({ name, email, phone, password });
        if (!result.ok) {
            metric('auth.register', 1, { outcome: 'duplicate_email' });
            return jsonNoStore({ error: result.error }, { status: 409 });
        }

        const ip = getClientIp(request);
        await clearLoginSecurityState(ip, email);

        const token = createSessionToken(result.user);
        metric('auth.register', 1, { outcome: 'success' });
        return jsonNoStore(
            {
                authenticated: true,
                user: result.user,
                security: formatPublicSecurity({ failedAttempts: 0, lockUntil: 0, captchaRequired: false })
            },
            {
                status: 201,
                headers: { 'Set-Cookie': buildSessionCookie(token, request) }
            }
        );
    } catch (error) {
        console.error('[api/auth/register] Error:', error);
        metric('auth.register', 1, { outcome: 'error' });
        return jsonNoStore({ error: 'Error interno al crear la cuenta.' }, { status: 500 });
    } finally {
        metric('auth.register.duration_ms', performance.now() - startedAt);
    }
}
