import { metric } from '@vercel/functions';
import { getCaptchaConfig, verifyServerCaptcha } from '../../lib/captcha.js';
import {
    buildSessionCookie,
    clearLoginSecurityState,
    createSessionToken,
    formatPublicSecurity,
    getClientIp,
    getLoginSecurityState,
    jsonNoStore,
    MAX_LOGIN_ATTEMPTS,
    recordFailedLogin,
    verifyPassword
} from '../../lib/security.js';
import { findUserByEmail } from '../../lib/users.js';

export async function POST(request) {
    const startedAt = performance.now();

    try {
        let body;
        try {
            body = await request.json();
        } catch {
            metric('auth.login', 1, { outcome: 'bad_request' });
            return jsonNoStore({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
        }

        const email = String(body?.email || '').trim().toLowerCase();
        const password = String(body?.password || '');
        const captchaToken = body?.captchaToken || '';
        const captchaAnswer = body?.captchaAnswer || '';
        const turnstileToken = body?.turnstileToken || '';
        const ip = getClientIp(request);

        if (!email || !password) {
            metric('auth.login', 1, { outcome: 'validation_error' });
            return jsonNoStore({ error: 'Ingresa tu correo electrónico y contraseña.' }, { status: 400 });
        }

        // 1. Verificar bloqueo temporal en servidor antes de hacer cualquier otra comprobación
        const currentSecurity = await getLoginSecurityState(ip, email);
        const now = Date.now();
        if (currentSecurity.lockUntil > now) {
            const publicSecurity = formatPublicSecurity(currentSecurity, now);
            metric('auth.login', 1, { outcome: 'locked' });
            return jsonNoStore(
                {
                    error: `Demasiados intentos fallidos (${MAX_LOGIN_ATTEMPTS}). Acceso bloqueado temporalmente: espera ${publicSecurity.lockRemainingSeconds}s.`,
                    code: 'LOCKED',
                    security: publicSecurity
                },
                {
                    status: 429,
                    headers: { 'Retry-After': String(publicSecurity.lockRemainingSeconds) }
                }
            );
        }

        // 2. Exigir y validar CAPTCHA en servidor si ya se alcanzaron 5 intentos fallidos
        const captchaConfig = getCaptchaConfig();
        if (currentSecurity.captchaRequired) {
            const captchaResult = await verifyServerCaptcha({
                captchaToken,
                captchaAnswer,
                turnstileToken,
                ip
            });

            if (!captchaResult.ok) {
                metric('auth.login', 1, { outcome: 'captcha_failed', captcha_mode: captchaConfig.mode });
                return jsonNoStore(
                    {
                        error: captchaResult.error,
                        code: 'CAPTCHA_FAILED',
                        security: formatPublicSecurity(currentSecurity, now),
                        captchaMode: captchaConfig.mode
                    },
                    { status: 400 }
                );
            }
        }

        // 3. Validar credenciales en servidor (scrypt + timingSafeEqual)
        const foundUser = await findUserByEmail(email);
        const validCredentials = foundUser ? verifyPassword(password, foundUser.passwordHash) : false;

        if (!validCredentials) {
            const updatedSecurity = await recordFailedLogin(ip, email, now);
            const publicSecurity = formatPublicSecurity(updatedSecurity, now);

            if (publicSecurity.isLocked) {
                metric('auth.login', 1, { outcome: 'lockout_triggered' });
                return jsonNoStore(
                    {
                        error: `Demasiados intentos fallidos (${MAX_LOGIN_ATTEMPTS}). Acceso bloqueado temporalmente por ${publicSecurity.lockRemainingSeconds}s. Al finalizar deberás completar un CAPTCHA.`,
                        code: 'LOCKED',
                        security: publicSecurity,
                        captchaMode: captchaConfig.mode
                    },
                    {
                        status: 429,
                        headers: { 'Retry-After': String(publicSecurity.lockRemainingSeconds) }
                    }
                );
            }

            metric('auth.login', 1, { outcome: 'invalid_credentials' });
            const remaining = publicSecurity.remainingAttempts;
            return jsonNoStore(
                {
                    error: `Correo o contraseña incorrectos. Te quedan ${remaining} ${remaining === 1 ? 'intento' : 'intentos'} antes del bloqueo temporal.`,
                    code: 'INVALID_CREDENTIALS',
                    security: publicSecurity,
                    captchaMode: captchaConfig.mode
                },
                { status: 401 }
            );
        }

        // 4. Login exitoso: limpiar intentos/bloqueo/CAPTCHA y emitir cookie HttpOnly firmada
        await clearLoginSecurityState(ip, email);
        const sessionUser = { name: foundUser.name, email: foundUser.email, phone: foundUser.phone || '' };
        const token = createSessionToken(sessionUser);

        metric('auth.login', 1, { outcome: 'success' });
        return jsonNoStore(
            {
                authenticated: true,
                user: sessionUser,
                security: formatPublicSecurity({ failedAttempts: 0, lockUntil: 0, captchaRequired: false }, now)
            },
            {
                status: 200,
                headers: { 'Set-Cookie': buildSessionCookie(token, request) }
            }
        );
    } catch (error) {
        console.error('[api/auth/login] Error:', error);
        metric('auth.login', 1, { outcome: 'error' });
        return jsonNoStore({ error: 'Error interno al procesar el inicio de sesión.' }, { status: 500 });
    } finally {
        metric('auth.login.duration_ms', performance.now() - startedAt);
    }
}
