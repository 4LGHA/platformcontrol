-- Performance Optimization Indexes for PostgreSQL Database
-- This script adds indexes to improve query performance for common operations

-- User-related indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_created_at ON users("createdAt");

-- User Profile indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_profiles_userId ON user_profiles("userId");

-- Account indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_accounts_userId ON accounts("userId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_accounts_provider ON accounts(provider);

-- Session indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_sessions_userId ON sessions("userId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_sessions_sessionToken ON sessions("sessionToken");

-- Product indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_vendorId ON products("vendorId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_categoryId ON products("categoryId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_status ON products(status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_sku ON products(sku);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_created_at ON products("createdAt");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_price ON products(price);

-- Category indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_categories_slug ON categories(slug);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_categories_parentId ON categories("parentId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_categories_isActive ON categories("isActive");

-- Order indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_customerId ON orders("customerId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_orderNumber ON orders("orderNumber");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_created_at ON orders("createdAt");

-- Order Item indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_order_items_orderId ON order_items("orderId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_order_items_productId ON order_items("productId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_order_items_vendorId ON order_items("vendorId");

-- Payment indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_orderId ON payments("orderId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_status ON payments(status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_stripePaymentId ON payments("stripePaymentId");

-- Transaction indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transactions_paymentId ON transactions("paymentId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transactions_payoutId ON transactions("payoutId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transactions_type ON transactions(type);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transactions_status ON transactions(status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transactions_created_at ON transactions("createdAt");

-- Payout indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payouts_vendorId ON payouts("vendorId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payouts_status ON payouts(status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payouts_created_at ON payouts("createdAt");

-- Product Review indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_product_reviews_productId ON product_reviews("productId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_product_reviews_userId ON product_reviews("userId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_product_reviews_rating ON product_reviews(rating);

-- Shipping Address indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_shipping_addresses_userId ON shipping_addresses("userId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_shipping_addresses_type ON shipping_addresses(type);

-- Shipment indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_shipments_orderId ON shipments("orderId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_shipments_status ON shipments(status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_shipments_trackingNumber ON shipments("trackingNumber");

-- Subscription indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_subscriptions_userId ON subscriptions("userId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_subscriptions_planId ON subscriptions("planId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);

-- Dispute indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_disputes_orderId ON disputes("orderId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_disputes_customerId ON disputes("customerId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_disputes_status ON disputes(status);

-- Dispute Message indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_dispute_messages_disputeId ON dispute_messages("disputeId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_dispute_messages_userId ON dispute_messages("userId");

-- Analytics Event indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_analytics_events_userId ON analytics_events("userId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_analytics_events_event ON analytics_events(event);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_analytics_events_created_at ON analytics_events("createdAt");

-- Report indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_reports_createdBy ON reports("createdBy");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_reports_type ON reports(type);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_reports_status ON reports(status);

-- Notification indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_notifications_userId ON notifications("userId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_notifications_type ON notifications(type);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_notifications_status ON notifications(status);

-- Platform Setting indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_platform_settings_key ON platform_settings(key);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_platform_settings_category ON platform_settings(category);

-- Composite indexes for common query patterns
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_customer_status ON orders("customerId", status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_status_created ON orders(status, "createdAt");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_vendor_status ON products("vendorId", status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_category_status ON products("categoryId", status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transactions_payment_type ON transactions("paymentId", type);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_notifications_user_status ON notifications("userId", status);

-- JSONB indexes for PostgreSQL (when using Json fields)
-- These would be used when switching back to PostgreSQL with Json fields
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_profiles_notifications_gin ON user_profiles USING GIN (notifications);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_dimensions_gin ON products USING GIN (dimensions);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_tags_gin ON products USING GIN (tags);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_images_gin ON products USING GIN (images);