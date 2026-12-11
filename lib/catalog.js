export const DELIVERY_FEE = 1.50;

export const MENU_CATALOG = {
    1: { id: 1, name: 'Espresso Clásico', price: 3.50, image: 'img/expreso-category.jpg' },
    2: { id: 2, name: 'Cappuccino', price: 4.50, image: 'img/capuchino-category.jpg' },
    3: { id: 3, name: 'Latte Macchiato', price: 4.80, image: 'img/moca-category.jpg' },
    4: { id: 4, name: 'Mocha Premium', price: 5.20, image: 'img/cafe-viena.jpg' },
    5: { id: 5, name: 'Flat White', price: 4.60, image: 'img/cafe-australiano.jpg' },
    6: { id: 6, name: 'Café Irish', price: 6.50, image: 'img/cafe-irish.jpg' },
    7: { id: 7, name: 'Cold Brew', price: 4.90, image: 'img/cafe-helado.jpg' },
    8: { id: 8, name: 'Affogato', price: 5.80, image: 'img/cafe-liqueurs.jpg' }
};

export function sanitizeCartItems(rawItems) {
    if (!Array.isArray(rawItems)) return [];
    const byId = new Map();
    for (const entry of rawItems) {
        const id = Number(entry?.product_id ?? entry?.id);
        const qty = Math.floor(Number(entry?.quantity));
        const product = MENU_CATALOG[id];
        if (!product || !Number.isFinite(qty) || qty < 1) continue;
        const clamped = Math.min(50, (byId.get(id) || 0) + qty);
        byId.set(id, clamped);
    }
    return [...byId.entries()].map(([productId, quantity]) => {
        const product = MENU_CATALOG[productId];
        return {
            id: product.id,
            product_id: product.id,
            name: product.name,
            price: product.price,
            unit_price: product.price,
            image: product.image,
            quantity,
            line_subtotal: Number((product.price * quantity).toFixed(2))
        };
    });
}
