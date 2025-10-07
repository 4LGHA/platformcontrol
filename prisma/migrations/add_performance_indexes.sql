-- Performance optimization indexes for Platform Control & Revenue Management
-- This migration adds indexes to improve query performance on frequently accessed columns

-- User table indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users("createdAt");
CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, status);

-- User profiles indexes
CREATE INDEX IF NOT EXISTS idx_user_profiles_user_id ON user_profiles("userId");
CREATE INDEX IF NOT EXISTS idx_user_profiles_business_name ON user_profiles("businessName");
CREATE INDEX IF NOT EXISTS idx_user_profiles_business_type ON user_profiles("businessType");

-- Products indexes
CREATE INDEX IF NOT EXISTS idx_products_vendor_id ON products("vendorId");
CREATE INDEX IF NOT EXISTS idx_products_category_id ON products("categoryId");
CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);
CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
CREATE INDEX IF NOT EXISTS idx_products_is_featured ON products("isFeatured");
CREATE INDEX IF NOT EXISTS idx_products_price ON products(price);
CREATE INDEX IF NOT EXISTS idx_products_created_at ON products("createdAt");
CREATE INDEX IF NOT EXISTS idx_products_status_featured ON products(status, "isFeatured");
CREATE INDEX IF NOT EXISTS idx_products_vendor_status ON products("vendorId", status);
CREATE INDEX IF NOT EXISTS idx_products_category_status ON products("categoryId", status);
CREATE INDEX IF NOT EXISTS idx_products_price_status ON products(price, status);

-- Categories indexes
CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories(slug);
CREATE INDEX IF NOT EXISTS idx_categories_parent_id ON categories("parentId");
CREATE INDEX IF NOT EXISTS idx_categories_is_active ON categories("isActive");
CREATE INDEX IF NOT EXISTS idx_categories_sort_order ON categories("sortOrder");
CREATE INDEX IF NOT EXISTS idx_categories_parent_active ON categories("parentId", "isActive");

-- Orders indexes
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders("userId");
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders("createdAt");
CREATE INDEX IF NOT EXISTS idx_orders_updated_at ON orders("updatedAt");
CREATE INDEX IF NOT EXISTS idx_orders_total_amount ON orders("totalAmount");
CREATE INDEX IF NOT EXISTS idx_orders_user_status ON orders("userId", status);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, "createdAt");

-- Order items indexes
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items("orderId");
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON order_items("productId");
CREATE INDEX IF NOT EXISTS idx_order_items_vendor_id ON order_items("vendorId");
CREATE INDEX IF NOT EXISTS idx_order_items_order_product ON order_items("orderId", "productId");

-- Payments indexes
CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments("orderId");
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments("userId");
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_method ON payments(method);
CREATE INDEX IF NOT EXISTS idx_payments_created_at ON payments("createdAt");
CREATE INDEX IF NOT EXISTS idx_payments_stripe_payment_id ON payments("stripePaymentIntentId");
CREATE INDEX IF NOT EXISTS idx_payments_user_status ON payments("userId", status);
CREATE INDEX IF NOT EXISTS idx_payments_status_created ON payments(status, "createdAt");

-- Transactions indexes
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions("userId");
CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions("createdAt");
CREATE INDEX IF NOT EXISTS idx_transactions_user_type ON transactions("userId", type);
CREATE INDEX IF NOT EXISTS idx_transactions_status_created ON transactions(status, "createdAt");

-- Payouts indexes
CREATE INDEX IF NOT EXISTS idx_payouts_vendor_id ON payouts("vendorId");
CREATE INDEX IF NOT EXISTS idx_payouts_status ON payouts(status);
CREATE INDEX IF NOT EXISTS idx_payouts_created_at ON payouts("createdAt");
CREATE INDEX IF NOT EXISTS idx_payouts_vendor_status ON payouts("vendorId", status);

-- Product reviews indexes
CREATE INDEX IF NOT EXISTS idx_product_reviews_product_id ON product_reviews("productId");
CREATE INDEX IF NOT EXISTS idx_product_reviews_user_id ON product_reviews("userId");
CREATE INDEX IF NOT EXISTS idx_product_reviews_rating ON product_reviews(rating);
CREATE INDEX IF NOT EXISTS idx_product_reviews_created_at ON product_reviews("createdAt");
CREATE INDEX IF NOT EXISTS idx_product_reviews_product_rating ON product_reviews("productId", rating);

-- Shipments indexes
CREATE INDEX IF NOT EXISTS idx_shipments_order_id ON shipments("orderId");
CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(status);
CREATE INDEX IF NOT EXISTS idx_shipments_tracking_number ON shipments("trackingNumber");
CREATE INDEX IF NOT EXISTS idx_shipments_created_at ON shipments("createdAt");

-- Shipping addresses indexes
CREATE INDEX IF NOT EXISTS idx_shipping_addresses_user_id ON shipping_addresses("userId");
CREATE INDEX IF NOT EXISTS idx_shipping_addresses_is_default ON shipping_addresses("isDefault");

-- Disputes indexes
CREATE INDEX IF NOT EXISTS idx_disputes_order_id ON disputes("orderId");
CREATE INDEX IF NOT EXISTS idx_disputes_user_id ON disputes("userId");
CREATE INDEX IF NOT EXISTS idx_disputes_status ON disputes(status);
CREATE INDEX IF NOT EXISTS idx_disputes_created_at ON disputes("createdAt");

-- Notifications indexes
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications("userId");
CREATE INDEX IF NOT EXISTS idx_notifications_type ON notifications(type);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications("isRead");
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications("createdAt");
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications("userId", "isRead");

-- Analytics events indexes
CREATE INDEX IF NOT EXISTS idx_analytics_events_event_type ON analytics_events("eventType");
CREATE INDEX IF NOT EXISTS idx_analytics_events_user_id ON analytics_events("userId");
CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at ON analytics_events("createdAt");
CREATE INDEX IF NOT EXISTS idx_analytics_events_type_created ON analytics_events("eventType", "createdAt");

-- Reports indexes
CREATE INDEX IF NOT EXISTS idx_reports_type ON reports(type);
CREATE INDEX IF NOT EXISTS idx_reports_period ON reports(period);
CREATE INDEX IF NOT EXISTS idx_reports_created_at ON reports("createdAt");
CREATE INDEX IF NOT EXISTS idx_reports_type_period ON reports(type, period);

-- Subscriptions indexes
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions("userId");
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_subscription_id ON subscriptions("stripeSubscriptionId");
CREATE INDEX IF NOT EXISTS idx_subscriptions_current_period_end ON subscriptions("currentPeriodEnd");

-- Platform settings indexes
CREATE INDEX IF NOT EXISTS idx_platform_settings_key ON platform_settings(key);
CREATE INDEX IF NOT EXISTS idx_platform_settings_updated_at ON platform_settings("updatedAt");

-- Accounts indexes (NextAuth)
CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON accounts("userId");
CREATE INDEX IF NOT EXISTS idx_accounts_provider ON accounts(provider);
CREATE INDEX IF NOT EXISTS idx_accounts_provider_account_id ON accounts("providerAccountId");

-- Sessions indexes (NextAuth)
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions("userId");
CREATE INDEX IF NOT EXISTS idx_sessions_session_token ON sessions("sessionToken");
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires);

-- Full-text search indexes (PostgreSQL specific)
CREATE INDEX IF NOT EXISTS idx_products_search ON products USING gin(to_tsvector('english', name || ' ' || COALESCE(description, '')));
CREATE INDEX IF NOT EXISTS idx_categories_search ON categories USING gin(to_tsvector('english', name || ' ' || COALESCE(description, '')));
CREATE INDEX IF NOT EXISTS idx_users_search ON users USING gin(to_tsvector('english', COALESCE(email, '')));

-- Composite indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_products_active_featured ON products(status, "isFeatured") WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_orders_user_date_range ON orders("userId", "createdAt") WHERE status IN ('PENDING', 'PROCESSING', 'SHIPPED');
CREATE INDEX IF NOT EXISTS idx_payments_successful ON payments(status, "createdAt") WHERE status = 'SUCCEEDED';
CREATE INDEX IF NOT EXISTS idx_analytics_user_events ON analytics_events("userId", "eventType", "createdAt");
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications("userId", "createdAt") WHERE "isRead" = false;