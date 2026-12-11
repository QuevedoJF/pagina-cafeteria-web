import { getCaptchaConfig } from '../../lib/captcha.js';
import {
    formatPublicSecurity,
    getClientIp,
    getLoginSecurityState,
    getSessionFromRequest,
    jsonNoStore
} from '../../lib/security.js';
import { getStoreBackendName } from '../../lib/store.js';

export async function GET(request) {
    try {
        const url = new URL(request.url);
        const email = url.searchParams.get('email') || '';
        const ip = getClientIp(request);

        const user = getSessionFromRequest(request);
        const securityState = await getLoginSecurityState(ip, email);
        const captcha = getCaptchaConfig();

        return jsonNoStore({
            authenticated: Boolean(user),
            user: user || null,
            security: formatPublicSecurity(securityState),
            captchaMode: captcha.mode,
            turnstileSiteKey: captcha.siteKey,
            storageBackend: getStoreBackendName()
        });
    } catch (error) {
        console.error('[api/auth/status] Error:', error);
        return jsonNoStore({ error: 'No se pudo consultar el estado de autenticación.' }, { status: 500 });
    }
}
