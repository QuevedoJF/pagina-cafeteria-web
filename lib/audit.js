import { isPostgresConfigured, runWithRlsContext } from './db.js';
import { getClientIp, jsonNoStore, sha256Hex } from './security.js';
import { storeGet, storeSet } from './store.js';

const AUDIT_STORE_KEY = 'audit:recent_logs';
const ALERT_COOLDOWN_SECONDS = 300; // 5 minutos por tipo de alerta para evitar spam

async function sendSecurityEmailAlert({ eventType, severity, route, actorEmail, details }) {
    const apiKey = process.env.RESEND_API_KEY;
    const to = process.env.ALERT_EMAIL_TO;
    const from = process.env.ALERT_EMAIL_FROM || 'El Aroma Alertas <alertas@elaromacafe.com>';

    if (!apiKey || !to) {
        return false;
    }

    const cooldownKey = `alert:cooldown:${sha256Hex(`${eventType}:${route}`)}`;
    const recent = await storeGet(cooldownKey);
    if (recent) return false;
    await storeSet(cooldownKey, { sentAt: Date.now() }, ALERT_COOLDOWN_SECONDS);

    try {
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                from,
                to: to.split(',').map(s => s.trim()).filter(Boolean),
                subject: `[El Aroma][${severity.toUpperCase()}] Actividad detectada: ${eventType}`,
                text: [
                    `Evento: ${eventType}`,
                    `Severidad: ${severity}`,
                    `Ruta: ${route}`,
                    `Usuario/Correo: ${actorEmail || 'anonimo'}`,
                    `Fecha (UTC): ${new Date().toISOString()}`,
                    `Detalle: ${JSON.stringify(details || {})}`
                ].join('\n')
            })
        });
        if (!res.ok) {
            console.error('[audit] Error enviando alerta por correo:', res.status);
            return false;
        }
        return true;
    } catch (err) {
        console.error('[audit] Falló el envío de alerta por correo:', err);
        return false;
    }
}

export async function logAuditEvent({
    eventType,
    severity = 'info',
    request = null,
    user = null,
    actorEmail = '',
    route = '',
    details = {},
    notifyEmail = false
}) {
    const ipHash = request ? sha256Hex(getClientIp(request)) : '';
    const email = (user?.email || actorEmail || '').toLowerCase();
    const record = {
        event_type: eventType,
        severity,
        actor_user_id: user?.id || null,
        actor_email: email,
        ip_hash: ipHash,
        route,
        details,
        created_at: new Date().toISOString()
    };

    const logLine = JSON.stringify({ scope: 'elaroma-audit', ...record });
    if (severity === 'error') {
        console.error(logLine);
    } else if (severity === 'security' || severity === 'warn') {
        console.warn(logLine);
    } else if (process.env.NODE_ENV !== 'test') {
        console.info(logLine);
    }

    try {
        if (isPostgresConfigured()) {
            await runWithRlsContext({ userId: '', role: 'system' }, (sql) => [
                sql`
                    INSERT INTO audit_logs (event_type, severity, actor_user_id, actor_email, ip_hash, route, details)
                    VALUES (
                        ${record.event_type},
                        ${record.severity},
                        ${record.actor_user_id ? record.actor_user_id : null}::uuid,
                        ${record.actor_email},
                        ${record.ip_hash},
                        ${record.route},
                        ${JSON.stringify(record.details)}::jsonb
                    )
                `
            ]);
        } else {
            const existing = await storeGet(AUDIT_STORE_KEY);
            const list = Array.isArray(existing) ? existing : [];
            list.unshift(record);
            await storeSet(AUDIT_STORE_KEY, list.slice(0, 100), 60 * 60 * 24 * 7);
        }
    } catch (err) {
        console.error('[audit] No se pudo persistir audit_log:', err);
    }

    if (notifyEmail || severity === 'security' || severity === 'error') {
        await sendSecurityEmailAlert({
            eventType,
            severity,
            route,
            actorEmail: email,
            details
        });
    }
}

export async function getRecentAuditLogs(limit = 50) {
    if (isPostgresConfigured()) {
        const [rows] = await runWithRlsContext({ userId: '', role: 'admin' }, (sql) => [
            sql`
                SELECT id, event_type, severity, actor_user_id, actor_email, route, details, created_at
                FROM audit_logs
                ORDER BY created_at DESC
                LIMIT ${limit}
            `
        ]);
        return rows || [];
    }
    const existing = await storeGet(AUDIT_STORE_KEY);
    return Array.isArray(existing) ? existing.slice(0, limit) : [];
}

/**
 * Manejo seguro de errores: registra el detalle técnico solo en el servidor
 * y responde al cliente con un mensaje genérico sin filtrar internals.
 */
export async function handleApiError({
    route,
    error,
    request = null,
    user = null,
    publicMessage = 'Ocurrió un error inesperado. Inténtalo nuevamente en unos momentos.'
}) {
    console.error(`[${route}] Error interno:`, error);
    await logAuditEvent({
        eventType: 'server_error',
        severity: 'error',
        request,
        user,
        route,
        details: {
            message: error instanceof Error ? error.message : String(error),
            code: error?.code || null
        },
        notifyEmail: true
    });
    return jsonNoStore({ error: publicMessage, code: 'INTERNAL_ERROR' }, { status: 500 });
}
