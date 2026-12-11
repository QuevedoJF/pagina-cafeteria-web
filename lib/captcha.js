import crypto from 'node:crypto';
import { getAuthSecret, sha256Hex } from './security.js';
import { storeDelete, storeGet, storeSet } from './store.js';

const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CAPTCHA_TTL_SECONDS = 300; // 5 minutos

export function getCaptchaConfig() {
    const siteKey = process.env.TURNSTILE_SITE_KEY || '';
    const secretKey = process.env.TURNSTILE_SECRET_KEY || '';
    if (siteKey && secretKey) {
        return { mode: 'turnstile', siteKey };
    }
    return { mode: 'svg', siteKey: null };
}

function signCaptchaPayload(payloadB64) {
    return crypto
        .createHmac('sha256', getAuthSecret())
        .update(`captcha::${payloadB64}`)
        .digest('base64url');
}

function hashAnswer(answer, nonce) {
    return sha256Hex(`${getAuthSecret()}::${nonce}::${answer.trim().toUpperCase()}`);
}

function buildCaptchaSvg(code) {
    const width = 210;
    const height = 58;
    const palette = ['#2C1810', '#6E4220', '#8B5A2B', '#4A2B1D'];
    const lines = [];
    const dots = [];
    const chars = [];

    for (let i = 0; i < 6; i++) {
        const x1 = crypto.randomInt(0, width);
        const y1 = crypto.randomInt(0, height);
        const x2 = crypto.randomInt(0, width);
        const y2 = crypto.randomInt(0, height);
        const color = i % 2 === 0 ? 'rgba(139,90,43,0.35)' : 'rgba(212,165,116,0.55)';
        const strokeWidth = (1.2 + (crypto.randomInt(0, 10) / 10)).toFixed(1);
        lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${strokeWidth}" />`);
    }

    for (let i = 0; i < 40; i++) {
        const cx = crypto.randomInt(2, width - 2);
        const cy = crypto.randomInt(2, height - 2);
        dots.push(`<circle cx="${cx}" cy="${cy}" r="1.2" fill="rgba(44,24,16,0.22)" />`);
    }

    for (let i = 0; i < code.length; i++) {
        const x = 22 + i * 31;
        const y = 37 + crypto.randomInt(-4, 5);
        const angle = crypto.randomInt(-24, 25);
        const fontSize = 24 + crypto.randomInt(0, 5);
        const fill = palette[crypto.randomInt(0, palette.length)];
        chars.push(
            `<text x="${x}" y="${y}" fill="${fill}" font-family="Georgia, 'Playfair Display', serif" font-weight="700" font-size="${fontSize}" text-anchor="middle" transform="rotate(${angle} ${x} ${y})">${code[i]}</text>`
        );
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Código de verificación CAPTCHA"><rect width="100%" height="100%" rx="8" fill="#FDFBF7"/>${lines.join('')}${dots.join('')}${chars.join('')}</svg>`;
}

export async function createSvgCaptcha() {
    let code = '';
    for (let i = 0; i < 6; i++) {
        code += CAPTCHA_CHARS[crypto.randomInt(0, CAPTCHA_CHARS.length)];
    }

    const nonce = crypto.randomBytes(12).toString('hex');
    const exp = Date.now() + CAPTCHA_TTL_SECONDS * 1000;
    const payload = {
        nonce,
        answerHash: hashAnswer(code, nonce),
        exp
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = signCaptchaPayload(payloadB64);

    // Registrar nonce de un solo uso en el servidor
    await storeSet(`captcha:${nonce}`, { active: true }, CAPTCHA_TTL_SECONDS);

    return {
        captchaToken: `${payloadB64}.${signature}`,
        svg: buildCaptchaSvg(code),
        expiresInSeconds: CAPTCHA_TTL_SECONDS,
        // Solo expuesto internamente si el caller es un test automatizado
        ...(process.env.NODE_ENV === 'test' ? { _testCode: code } : {})
    };
}

async function verifyTurnstileToken(turnstileToken, ip) {
    if (!turnstileToken || typeof turnstileToken !== 'string') {
        return { ok: false, error: 'Debes completar la verificación de Cloudflare Turnstile.' };
    }

    const formData = new URLSearchParams();
    formData.set('secret', process.env.TURNSTILE_SECRET_KEY);
    formData.set('response', turnstileToken);
    if (ip) formData.set('remoteip', ip);

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString()
    });

    if (!res.ok) {
        console.error('[captcha] Turnstile siteverify HTTP error:', res.status);
        return { ok: false, error: 'No se pudo verificar el CAPTCHA. Inténtalo nuevamente.' };
    }

    const data = await res.json();
    if (!data.success) {
        return { ok: false, error: 'Verificación CAPTCHA fallida o expirada. Inténtalo de nuevo.' };
    }
    return { ok: true };
}

async function verifySvgCaptcha(captchaToken, captchaAnswer) {
    if (!captchaToken || typeof captchaToken !== 'string' || !captchaAnswer || typeof captchaAnswer !== 'string') {
        return { ok: false, error: 'Debes completar el código CAPTCHA para continuar.' };
    }

    const parts = captchaToken.split('.');
    if (parts.length !== 2) {
        return { ok: false, error: 'CAPTCHA inválido. Genera un código nuevo.' };
    }

    const [payloadB64, sig] = parts;
    const expectedSig = signCaptchaPayload(payloadB64);
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return { ok: false, error: 'CAPTCHA inválido. Genera un código nuevo.' };
    }

    let payload;
    try {
        payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    } catch {
        return { ok: false, error: 'CAPTCHA inválido. Genera un código nuevo.' };
    }

    if (!payload.nonce || !payload.answerHash || !payload.exp || Date.now() > payload.exp) {
        return { ok: false, error: 'El código CAPTCHA expiró. Solicita uno nuevo.' };
    }

    // Consumo de un solo uso: impide replay y fuerza bruta sobre el mismo reto
    const nonceKey = `captcha:${payload.nonce}`;
    const storedNonce = await storeGet(nonceKey);
    await storeDelete(nonceKey);

    if (!storedNonce || !storedNonce.active) {
        return { ok: false, error: 'El código CAPTCHA ya fue usado o expiró. Solicita uno nuevo.' };
    }

    const computedBuf = Buffer.from(hashAnswer(captchaAnswer, payload.nonce), 'hex');
    const expectedHashBuf = Buffer.from(payload.answerHash, 'hex');
    if (computedBuf.length !== expectedHashBuf.length || !crypto.timingSafeEqual(computedBuf, expectedHashBuf)) {
        return { ok: false, error: 'Código CAPTCHA incorrecto. Se ha generado uno nuevo.' };
    }

    return { ok: true };
}

export async function verifyServerCaptcha({ captchaToken, captchaAnswer, turnstileToken, ip }) {
    const config = getCaptchaConfig();
    if (config.mode === 'turnstile') {
        return verifyTurnstileToken(turnstileToken, ip);
    }
    return verifySvgCaptcha(captchaToken, captchaAnswer);
}
