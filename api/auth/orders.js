import { metric } from '@vercel/functions';
import { getSessionFromRequest, jsonNoStore } from '../../lib/security.js';
import { addUserOrder, getUserOrders } from '../../lib/users.js';

const DELIVERY_FEE = 1.50;
const MENU_PRICES = {
    1: { name: 'Espresso Clásico', price: 3.50 },
    2: { name: 'Cappuccino', price: 4.50 },
    3: { name: 'Latte Macchiato', price: 4.80 },
    4: { name: 'Mocha Premium', price: 5.20 },
    5: { name: 'Flat White', price: 4.60 },
    6: { name: 'Café Irish', price: 6.50 },
    7: { name: 'Cold Brew', price: 4.90 },
    8: { name: 'Affogato', price: 5.80 }
};

export async function GET(request) {
    try {
        const user = getSessionFromRequest(request);
        if (!user) {
            return jsonNoStore({ error: 'Inicia sesión para consultar tus pedidos.' }, { status: 401 });
        }
        const orders = await getUserOrders(user.email);
        return jsonNoStore({ orders });
    } catch (error) {
        console.error('[api/auth/orders] GET Error:', error);
        return jsonNoStore({ error: 'No se pudieron cargar tus pedidos.' }, { status: 500 });
    }
}

export async function POST(request) {
    const startedAt = performance.now();

    try {
        const user = getSessionFromRequest(request);
        if (!user) {
            metric('orders.created', 1, { outcome: 'unauthorized' });
            return jsonNoStore({ error: 'Inicia sesión para finalizar tu pedido.' }, { status: 401 });
        }

        let body;
        try {
            body = await request.json();
        } catch {
            metric('orders.created', 1, { outcome: 'bad_request' });
            return jsonNoStore({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
        }

        const rawItems = Array.isArray(body?.items) ? body.items : [];
        const mode = body?.mode === 'delivery' ? 'delivery' : 'pickup';
        const address = String(body?.address || '').trim().slice(0, 200);
        const notes = String(body?.notes || '').trim().slice(0, 300);

        if (rawItems.length === 0) {
            metric('orders.created', 1, { outcome: 'validation_error' });
            return jsonNoStore({ error: 'Tu carrito está vacío.' }, { status: 400 });
        }

        if (mode === 'delivery' && address.length < 6) {
            metric('orders.created', 1, { outcome: 'validation_error' });
            return jsonNoStore({ error: 'Escribe la dirección de entrega (mínimo 6 caracteres).' }, { status: 400 });
        }

        // Calcular precios en el servidor (nunca confiar en totales del cliente)
        const items = [];
        for (const entry of rawItems) {
            const id = Number(entry?.id);
            const qty = Math.floor(Number(entry?.quantity));
            const product = MENU_PRICES[id];
            if (!product || !Number.isFinite(qty) || qty < 1 || qty > 50) {
                metric('orders.created', 1, { outcome: 'validation_error' });
                return jsonNoStore({ error: 'Hay productos inválidos en el carrito.' }, { status: 400 });
            }
            items.push({ id, name: product.name, quantity: qty, price: product.price });
        }

        const subtotal = Number(items.reduce((sum, i) => sum + i.price * i.quantity, 0).toFixed(2));
        const delivery = mode === 'delivery' ? DELIVERY_FEE : 0;
        const total = Number((subtotal + delivery).toFixed(2));

        const order = {
            id: String(Date.now()).slice(-6),
            date: new Date().toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' }),
            items,
            mode,
            address: mode === 'delivery' ? address : '',
            notes,
            subtotal,
            delivery,
            total,
            status: 'En preparación'
        };

        await addUserOrder(user.email, order);
        metric('orders.created', 1, { outcome: 'success', mode });
        return jsonNoStore({ order }, { status: 201 });
    } catch (error) {
        console.error('[api/auth/orders] POST Error:', error);
        metric('orders.created', 1, { outcome: 'error' });
        return jsonNoStore({ error: 'No se pudo registrar el pedido.' }, { status: 500 });
    } finally {
        metric('orders.duration_ms', performance.now() - startedAt);
    }
}
