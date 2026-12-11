-- Migración 002: Roles (RBAC), Row Level Security (RLS), mensajes de contacto y logs de auditoría
-- Requiere haber aplicado 001_auth_cart_orders.sql

-- 1. Columna de rol en usuarios ('customer' | 'admin')
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer', 'admin'));

-- 2. Mensajes de contacto validados desde backend
CREATE TABLE IF NOT EXISTS contact_messages (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    name VARCHAR(80) NOT NULL,
    email VARCHAR(255) NOT NULL,
    message VARCHAR(1000) NOT NULL,
    ip_hash VARCHAR(64) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created ON contact_messages (created_at DESC);

-- 3. Logs de auditoría (logins, cambios de datos, actividad sospechosa y errores)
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
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_event ON audit_logs (event_type, created_at DESC);

-- 4. Activar Row Level Security (RLS) en TODAS las tablas
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;

ALTER TABLE cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE cart_items FORCE ROW LEVEL SECURITY;

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items FORCE ROW LEVEL SECURITY;

ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_messages FORCE ROW LEVEL SECURITY;

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

-- 5. Políticas RLS: cada usuario solo ve y edita sus propios datos;
--    el rol 'admin' o el contexto 'system' (rutas de login/registro) tiene acceso controlado.

-- USERS
DROP POLICY IF EXISTS users_select_own ON users;
CREATE POLICY users_select_own ON users
    FOR SELECT
    USING (
        current_setting('app.current_user_role', true) IN ('admin', 'system')
        OR id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    );

DROP POLICY IF EXISTS users_insert_system ON users;
CREATE POLICY users_insert_system ON users
    FOR INSERT
    WITH CHECK (
        current_setting('app.current_user_role', true) IN ('admin', 'system')
    );

DROP POLICY IF EXISTS users_update_own ON users;
CREATE POLICY users_update_own ON users
    FOR UPDATE
    USING (
        current_setting('app.current_user_role', true) = 'admin'
        OR id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    )
    WITH CHECK (
        current_setting('app.current_user_role', true) = 'admin'
        OR id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    );

-- CART_ITEMS
DROP POLICY IF EXISTS cart_items_own_all ON cart_items;
CREATE POLICY cart_items_own_all ON cart_items
    FOR ALL
    USING (
        current_setting('app.current_user_role', true) = 'admin'
        OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    )
    WITH CHECK (
        current_setting('app.current_user_role', true) = 'admin'
        OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    );

-- ORDERS
DROP POLICY IF EXISTS orders_select_own ON orders;
CREATE POLICY orders_select_own ON orders
    FOR SELECT
    USING (
        current_setting('app.current_user_role', true) = 'admin'
        OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    );

DROP POLICY IF EXISTS orders_insert_own ON orders;
CREATE POLICY orders_insert_own ON orders
    FOR INSERT
    WITH CHECK (
        current_setting('app.current_user_role', true) = 'admin'
        OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    );

DROP POLICY IF EXISTS orders_update_admin ON orders;
CREATE POLICY orders_update_admin ON orders
    FOR UPDATE
    USING (current_setting('app.current_user_role', true) = 'admin')
    WITH CHECK (current_setting('app.current_user_role', true) = 'admin');

-- ORDER_ITEMS (vinculado a la propiedad de orders.user_id)
DROP POLICY IF EXISTS order_items_select_own ON order_items;
CREATE POLICY order_items_select_own ON order_items
    FOR SELECT
    USING (
        current_setting('app.current_user_role', true) = 'admin'
        OR EXISTS (
            SELECT 1 FROM orders o
            WHERE o.id = order_items.order_id
              AND o.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
    );

DROP POLICY IF EXISTS order_items_insert_own ON order_items;
CREATE POLICY order_items_insert_own ON order_items
    FOR INSERT
    WITH CHECK (
        current_setting('app.current_user_role', true) = 'admin'
        OR EXISTS (
            SELECT 1 FROM orders o
            WHERE o.id = order_items.order_id
              AND o.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
    );

-- CONTACT_MESSAGES
DROP POLICY IF EXISTS contact_messages_insert_any ON contact_messages;
CREATE POLICY contact_messages_insert_any ON contact_messages
    FOR INSERT
    WITH CHECK (
        current_setting('app.current_user_role', true) IN ('admin', 'system', 'customer')
    );

DROP POLICY IF EXISTS contact_messages_select_own_or_admin ON contact_messages;
CREATE POLICY contact_messages_select_own_or_admin ON contact_messages
    FOR SELECT
    USING (
        current_setting('app.current_user_role', true) = 'admin'
        OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    );

-- AUDIT_LOGS (solo inserción controlada y lectura exclusiva para admin)
DROP POLICY IF EXISTS audit_logs_insert_system ON audit_logs;
CREATE POLICY audit_logs_insert_system ON audit_logs
    FOR INSERT
    WITH CHECK (
        current_setting('app.current_user_role', true) IN ('admin', 'system')
    );

DROP POLICY IF EXISTS audit_logs_select_admin ON audit_logs;
CREATE POLICY audit_logs_select_admin ON audit_logs
    FOR SELECT
    USING (current_setting('app.current_user_role', true) = 'admin');
