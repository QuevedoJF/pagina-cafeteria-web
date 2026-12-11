import { neon } from '@neondatabase/serverless';

let sqlClient = null;
let schemaReadyPromise = null;

export function getDatabaseUrl() {
    return process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
}

export function isPostgresConfigured() {
    return Boolean(getDatabaseUrl());
}

export function getSql() {
    const url = getDatabaseUrl();
    if (!url) return null;
    if (!sqlClient) {
        sqlClient = neon(url);
    }
    return sqlClient;
}

/**
 * Ejecuta una transacción con contexto RLS explícito (app.current_user_id y app.current_user_role)
 * para que las políticas de Row Level Security de PostgreSQL se apliquen en cada consulta.
 */
export async function runWithRlsContext({ userId = '', role = 'system' }, queryFactory) {
    const sql = getSql();
    if (!sql) return null;
    await ensureDatabaseSchema();
    const queries = [
        sql`SELECT set_config('app.current_user_id', ${String(userId || '')}, true)`,
        sql`SELECT set_config('app.current_user_role', ${String(role || 'system')}, true)`,
        ...queryFactory(sql)
    ];
    const results = await sql.transaction(queries);
    return results.slice(2);
}

export async function ensureDatabaseSchema() {
    const sql = getSql();
    if (!sql) return false;
    if (!schemaReadyPromise) {
        schemaReadyPromise = (async () => {
            await sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`;
            await sql`
                CREATE TABLE IF NOT EXISTS users (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    name VARCHAR(80) NOT NULL,
                    email VARCHAR(255) NOT NULL UNIQUE,
                    phone VARCHAR(30) NOT NULL DEFAULT '',
                    role VARCHAR(20) NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
                    password_hash TEXT NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    CONSTRAINT users_email_lowercase CHECK (email = LOWER(email))
                )
            `;
            await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'customer'`;
            await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email))`;
            await sql`
                CREATE TABLE IF NOT EXISTS cart_items (
                    id BIGSERIAL PRIMARY KEY,
                    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    product_id INTEGER NOT NULL,
                    quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 50),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    CONSTRAINT uq_cart_user_product UNIQUE (user_id, product_id)
                )
            `;
            await sql`CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON cart_items (user_id)`;
            await sql`
                CREATE TABLE IF NOT EXISTS orders (
                    id VARCHAR(24) PRIMARY KEY,
                    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    mode VARCHAR(20) NOT NULL CHECK (mode IN ('pickup', 'delivery')),
                    address VARCHAR(200) NOT NULL DEFAULT '',
                    notes VARCHAR(300) NOT NULL DEFAULT '',
                    subtotal NUMERIC(10, 2) NOT NULL CHECK (subtotal >= 0),
                    delivery_fee NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
                    total NUMERIC(10, 2) NOT NULL CHECK (total >= 0),
                    status VARCHAR(40) NOT NULL DEFAULT 'En preparación',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            `;
            await sql`CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders (user_id, created_at DESC)`;
            await sql`
                CREATE TABLE IF NOT EXISTS order_items (
                    id BIGSERIAL PRIMARY KEY,
                    order_id VARCHAR(24) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
                    product_id INTEGER NOT NULL,
                    product_name VARCHAR(120) NOT NULL,
                    quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 50),
                    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
                    line_subtotal NUMERIC(10, 2) NOT NULL CHECK (line_subtotal >= 0)
                )
            `;
            await sql`CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items (order_id)`;
            await sql`
                CREATE TABLE IF NOT EXISTS contact_messages (
                    id BIGSERIAL PRIMARY KEY,
                    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
                    name VARCHAR(80) NOT NULL,
                    email VARCHAR(255) NOT NULL,
                    message VARCHAR(1000) NOT NULL,
                    ip_hash VARCHAR(64) NOT NULL DEFAULT '',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            `;
            await sql`
                CREATE TABLE IF NOT EXISTS audit_logs (
                    id BIGSERIAL PRIMARY KEY,
                    event_type VARCHAR(64) NOT NULL,
                    severity VARCHAR(16) NOT NULL CHECK (severity IN ('info', 'warn', 'error', 'security')),
                    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
                    actor_email VARCHAR(255) NOT NULL DEFAULT '',
                    ip_hash VARCHAR(64) NOT NULL DEFAULT '',
                    route VARCHAR(120) NOT NULL DEFAULT '',
                    details JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            `;
            return true;
        })().catch((err) => {
            schemaReadyPromise = null;
            throw err;
        });
    }
    return schemaReadyPromise;
}
