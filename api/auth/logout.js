import { buildClearSessionCookie, jsonNoStore } from '../../lib/security.js';

export async function POST(request) {
    try {
        return jsonNoStore(
            { authenticated: false, user: null },
            {
                status: 200,
                headers: { 'Set-Cookie': buildClearSessionCookie(request) }
            }
        );
    } catch (error) {
        console.error('[api/auth/logout] Error:', error);
        return jsonNoStore({ error: 'No se pudo cerrar la sesión.' }, { status: 500 });
    }
}
