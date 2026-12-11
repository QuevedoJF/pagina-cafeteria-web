import { createSvgCaptcha, getCaptchaConfig } from '../../lib/captcha.js';
import { jsonNoStore } from '../../lib/security.js';

export async function GET() {
    try {
        const config = getCaptchaConfig();
        if (config.mode === 'turnstile') {
            return jsonNoStore({
                mode: 'turnstile',
                siteKey: config.siteKey
            });
        }

        const challenge = await createSvgCaptcha();
        return jsonNoStore({
            mode: 'svg',
            ...challenge
        });
    } catch (error) {
        console.error('[api/auth/captcha] Error:', error);
        return jsonNoStore({ error: 'No se pudo generar el CAPTCHA.' }, { status: 500 });
    }
}
