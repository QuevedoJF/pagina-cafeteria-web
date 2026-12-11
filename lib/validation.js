const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[0-9+\-\s().]{7,30}$/;

/**
 * Elimina caracteres de control peligrosos, tags HTML básicos y normaliza espacios.
 */
export function sanitizeText(value, { maxLength = 200, allowNewlines = false } = {}) {
    let str = String(value ?? '');
    // Eliminar bytes nulos y caracteres de control (preservando \n si allowNewlines)
    str = allowNewlines
        ? str.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
        : str.replace(/[\u0000-\u001F\u007F]/g, ' ');
    // Eliminar etiquetas HTML crudas para prevenir inyección persistida
    str = str.replace(/[<>]/g, '');
    str = allowNewlines
        ? str.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
        : str.replace(/\s+/g, ' ').trim();
    return str.slice(0, maxLength);
}

export function sanitizeEmail(value) {
    return sanitizeText(value, { maxLength: 255 }).toLowerCase();
}

export function sanitizePhone(value) {
    const clean = sanitizeText(value, { maxLength: 30 });
    return clean.replace(/[^0-9+\-\s().]/g, '').trim();
}

export function isValidEmailFormat(email) {
    return EMAIL_REGEX.test(email) && email.length <= 255;
}

export function validateLoginPayload(body) {
    const email = sanitizeEmail(body?.email);
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !isValidEmailFormat(email)) {
        return { ok: false, error: 'Ingresa un correo electrónico válido.' };
    }
    if (!password || password.length > 128) {
        return { ok: false, error: 'Ingresa una contraseña válida.' };
    }
    return {
        ok: true,
        data: {
            email,
            password,
            captchaToken: sanitizeText(body?.captchaToken, { maxLength: 512 }),
            captchaAnswer: sanitizeText(body?.captchaAnswer, { maxLength: 16 }),
            turnstileToken: sanitizeText(body?.turnstileToken, { maxLength: 2048 })
        }
    };
}

export function validateRegisterPayload(body) {
    const name = sanitizeText(body?.name, { maxLength: 80 });
    const email = sanitizeEmail(body?.email);
    const phone = sanitizePhone(body?.phone);
    const password = typeof body?.password === 'string' ? body.password : '';

    if (name.length < 2) {
        return { ok: false, error: 'Escribe tu nombre completo (mínimo 2 caracteres).' };
    }
    if (!isValidEmailFormat(email)) {
        return { ok: false, error: 'Ingresa un correo electrónico válido.' };
    }
    if (phone && !PHONE_REGEX.test(phone)) {
        return { ok: false, error: 'El teléfono ingresado no tiene un formato válido.' };
    }
    if (password.length < 8 || password.length > 128) {
        return { ok: false, error: 'La contraseña debe tener entre 8 y 128 caracteres.' };
    }

    return { ok: true, data: { name, email, phone, password } };
}

export function validateContactPayload(body) {
    const name = sanitizeText(body?.name, { maxLength: 80 });
    const email = sanitizeEmail(body?.email);
    const message = sanitizeText(body?.message, { maxLength: 1000, allowNewlines: true });

    if (name.length < 2) {
        return { ok: false, error: 'Escribe tu nombre (mínimo 2 caracteres).' };
    }
    if (!isValidEmailFormat(email)) {
        return { ok: false, error: 'Escribe un correo electrónico válido.' };
    }
    if (message.length < 10) {
        return { ok: false, error: 'El mensaje debe tener al menos 10 caracteres.' };
    }

    return { ok: true, data: { name, email, message } };
}
