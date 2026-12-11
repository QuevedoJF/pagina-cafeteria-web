import { metric } from '@vercel/functions';
import { handleApiError, logAuditEvent } from '../../lib/audit.js';
import { getCaptchaConfig, verifyServerCaptcha } from '../../lib/captcha.js';
import { attachRateLimitHeaders, checkRateLimit } from '../../lib/ratelimit.js';
import {
    buildSessionCookie,
    clearLoginSecurityState,
    createSessionToken,
    formatPublicSecurity,
    getClientIp,
    getLoginSecurityState,
    getSessionFromRequest,
    jsonNoStore,
    MAX_LOGIN_ATTEMPTS,
    recordFailedLogin,
    verifyPassword
} from '../../lib/security.js';
import { findUserByEmail } from '../../lib/users.js';
import { validateLoginPayload } from '../../lib/validation.js';

export async function POST(request) {
    const startedAt = performance.now();
    const existingSession = getSessionFromRequest(request);

    const rl = await checkRateLimit(request, { route: 'auth.login', user: existingSession });
    if (!rl.allowed) {
        await logAuditEvent({
            eventType: 'rate_limit_exceeded',
            severity: 'security',
            request,
            user: existingSession,
            route: '/api/auth/login',
            notifyEmail: true
        });
        return rl.response;
    }

    try {
        let body;
        try {
            body = await request.json();
        } catch {
            metric('auth.login', 1, { outcome: 'bad_request' });
            return attachRateLimitHeaders(
                jsonNoStore({ error: 'Solicitud inválida.' }, { status: 400 }),
                rl.headers
            );
        }

        const validated = validateLoginPayload(body);
        if (!validated.ok) {
            metric('auth.login', 1, { outcome: 'validation_error' });
            return attachRateLimitHeaders(
                jsonNoStore({ error: validated.error }, { status: 400 }),
                rl.headers
            );
        }

        const { email, password, captchaToken, captchaAnswer, turnstileToken } = validated.data;
        const ip = getClientIp(request);

        // 1. Verificar bloqueo temporal en servidor
        const currentSecurity = await getLoginSecurityState(ip, email);
        const now = Date.now();
        if (currentSecurity.lockUntil > now) {
            const publicSecurity = formatPublicSecurity(currentSecurity, now);
            metric('auth.login', 1, { outcome: 'locked' });
            await logAuditEvent({
                eventType: 'login_blocked_attempt',
                severity: 'warn',
                request,
                actorEmail: email,
                route: '/api/auth/login',
                details: { lockRemainingSeconds: publicSecurity.lockRemainingSeconds }
            });
            return attachRateLimitHeaders(
                jsonNoStore(
                    {
                        error: `Demasiados intentos fallidos (${MAX_LOGIN_ATTEMPTS}). Acceso bloqueado temporalmente: espera ${publicSecurity.lockRemainingSeconds}s.`,
                        code: 'LOCKED',
                        security: publicSecurity
                    },
                    {
                        status: 429,
                        headers: { 'Retry-After': String(publicSecurity.lockRemainingSeconds) }
                    }
                ),
                rl.headers
            );
        }

        // 2. Exigir y validar CAPTCHA en servidor tras 5 intentos fallidos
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
                await logAuditEvent({
                    eventType: 'login_captcha_failed',
                    severity: 'warn',
                    request,
                    actorEmail: email,
                    route: '/api/auth/login',
                    details: { captchaMode: captchaConfig.mode }
                });
                return attachRateLimitHeaders(
                    jsonNoStore(
                        {
                            error: captchaResult.error,
                            code: 'CAPTCHA_FAILED',
                            security: formatPublicSecurity(currentSecurity, now),
                            captchaMode: captchaConfig.mode
                        },
                        { status: 400 }
                    ),
                    rl.headers
                );
            }
        }

        // 3. Validar credenciales por correo electrónico (scrypt + timingSafeEqual)
        const foundUser = await findUserByEmail(email);
        const validCredentials = foundUser ? verifyPassword(password, foundUser.passwordHash) : false;

        if (!validCredentials) {
            const updatedSecurity = await recordFailedLogin(ip, email, now);
            const publicSecurity = formatPublicSecurity(updatedSecurity, now);

            if (publicSecurity.isLocked) {
                metric('auth.login', 1, { outcome: 'lockout_triggered' });
                await logAuditEvent({
                    eventType: 'login_lockout_triggered',
                    severity: 'security',
                    request,
                    actorEmail: email,
                    route: '/api/auth/login',
                    details: { failedAttempts: publicSecurity.failedAttempts },
                    notifyEmail: true
                });
                return attachRateLimitHeaders(
                    jsonNoStore(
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
                    ),
                    rl.headers
                );
            }

            metric('auth.login', 1, { outcome: 'invalid_credentials' });
            await logAuditEvent({
                eventType: 'login_failed',
                severity: 'warn',
                request,
                actorEmail: email,
                route: '/api/auth/login',
                details: { failedAttempts: publicSecurity.failedAttempts }
            });
            const remaining = publicSecurity.remainingAttempts;
            return attachRateLimitHeaders(
                jsonNoStore(
                    {
                        error: `Correo electrónico o contraseña incorrectos. Te quedan ${remaining} ${remaining === 1 ? 'intento' : 'intentos'} antes del bloqueo temporal.`,
                        code: 'INVALID_CREDENTIALS',
                        security: publicSecurity,
                        captchaMode: captchaConfig.mode
                    },
                    { status: 401 }
                ),
                rl.headers
            );
        }

        // 4. Login exitoso
        await clearLoginSecurityState(ip, email);
        const sessionUser = {
            id: foundUser.id,
            name: foundUser.name,
            email: foundUser.email,
            phone: foundUser.phone || '',
            role: foundUser.role === 'admin' ? 'admin' : 'customer'
        };
        const token = createSessionToken(sessionUser);

        metric('auth.login', 1, { outcome: 'success' });
        await logAuditEvent({
            eventType: 'login_success',
            severity: 'info',
            request,
            user: sessionUser,
            route: '/api/auth/login'
        });

        return attachRateLimitHeaders(
            jsonNoStore(
                {
                    authenticated: true,
                    user: sessionUser,
                    security: formatPublicSecurity({ failedAttempts: 0, lockUntil: 0, captchaRequired: false }, now)
                },
                {
                    status: 200,
                    headers: { 'Set-Cookie': buildSessionCookie(token, request) }
                }
            ),
            rl.headers
        );
    } catch (error) {
        metric('auth.login', 1, { outcome: 'error' });
        return handleApiError({
            route: '/api/auth/login',
            error,
            request,
            user: existingSession,
            publicMessage: 'No se pudo procesar el inicio de sesión. Inténtalo de nuevo.'
        });
    } finally {
        metric('auth.login.duration_ms', performance.now() - startedAt);
    }
}
