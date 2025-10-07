-- Database Validation Constraints and Business Rules
-- This script adds constraints to ensure data integrity and enforce business rules

-- User constraints
-- Ensure email format is valid (basic check)
-- Note: SQLite has limited constraint support, so some constraints are commented for PostgreSQL

-- Product constraints
-- Ensure price is positive
-- ALTER TABLE products ADD CONSTRAINT chk_products_price_positive CHECK (price >= 0);

-- Ensure quantity is non-negative
-- ALTER TABLE products ADD CONSTRAINT chk_products_quantity_non_negative CHECK (quantity >= 0);

-- Order constraints
-- Ensure total amount is positive
-- ALTER TABLE orders ADD CONSTRAINT chk_orders_total_positive CHECK (total > 0);

-- Ensure subtotal is non-negative
-- ALTER TABLE orders ADD CONSTRAINT chk_orders_subtotal_non_negative CHECK (subtotal >= 0);

-- Order Item constraints
-- Ensure quantity is positive
-- ALTER TABLE order_items ADD CONSTRAINT chk_order_items_quantity_positive CHECK (quantity > 0);

-- Ensure unit price is non-negative
-- ALTER TABLE order_items ADD CONSTRAINT chk_order_items_unit_price_non_negative CHECK (unitPrice >= 0);

-- Payment constraints
-- Ensure amount is positive
-- ALTER TABLE payments ADD CONSTRAINT chk_payments_amount_positive CHECK (amount > 0);

-- Transaction constraints
-- Ensure amount is positive
-- ALTER TABLE transactions ADD CONSTRAINT chk_transactions_amount_positive CHECK (amount > 0);

-- Payout constraints
-- Ensure amount is positive
-- ALTER TABLE payouts ADD CONSTRAINT chk_payouts_amount_positive CHECK (amount > 0);

-- Product Review constraints
-- Ensure rating is between 1 and 5
-- ALTER TABLE product_reviews ADD CONSTRAINT chk_product_reviews_rating_range CHECK (rating >= 1 AND rating <= 5);

-- Shipping Method constraints
-- Ensure cost is non-negative
-- ALTER TABLE shipping_methods ADD CONSTRAINT chk_shipping_methods_cost_non_negative CHECK (cost >= 0);

-- Subscription Plan constraints
-- Ensure price is non-negative
-- ALTER TABLE subscription_plans ADD CONSTRAINT chk_subscription_plans_price_non_negative CHECK (price >= 0);

-- Subscription constraints
-- Ensure current period end is after start
-- ALTER TABLE subscriptions ADD CONSTRAINT chk_subscriptions_period_valid 
--   CHECK (currentPeriodEnd > currentPeriodStart);

-- SQLite-compatible constraints using triggers
-- Since SQLite has limited CHECK constraint support, we use triggers for validation

-- Trigger for product price validation
CREATE TRIGGER IF NOT EXISTS trg_products_price_check
BEFORE INSERT ON products
FOR EACH ROW
WHEN NEW.price < 0
BEGIN
  SELECT RAISE(ABORT, 'Product price must be non-negative');
END;

CREATE TRIGGER IF NOT EXISTS trg_products_price_update_check
BEFORE UPDATE ON products
FOR EACH ROW
WHEN NEW.price < 0
BEGIN
  SELECT RAISE(ABORT, 'Product price must be non-negative');
END;

-- Trigger for product quantity validation
CREATE TRIGGER IF NOT EXISTS trg_products_quantity_check
BEFORE INSERT ON products
FOR EACH ROW
WHEN NEW.quantity < 0
BEGIN
  SELECT RAISE(ABORT, 'Product quantity must be non-negative');
END;

CREATE TRIGGER IF NOT EXISTS trg_products_quantity_update_check
BEFORE UPDATE ON products
FOR EACH ROW
WHEN NEW.quantity < 0
BEGIN
  SELECT RAISE(ABORT, 'Product quantity must be non-negative');
END;

-- Trigger for order total validation
CREATE TRIGGER IF NOT EXISTS trg_orders_total_check
BEFORE INSERT ON orders
FOR EACH ROW
WHEN NEW.total <= 0
BEGIN
  SELECT RAISE(ABORT, 'Order total must be positive');
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_total_update_check
BEFORE UPDATE ON orders
FOR EACH ROW
WHEN NEW.total <= 0
BEGIN
  SELECT RAISE(ABORT, 'Order total must be positive');
END;

-- Trigger for order item quantity validation
CREATE TRIGGER IF NOT EXISTS trg_order_items_quantity_check
BEFORE INSERT ON order_items
FOR EACH ROW
WHEN NEW.quantity <= 0
BEGIN
  SELECT RAISE(ABORT, 'Order item quantity must be positive');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_items_quantity_update_check
BEFORE UPDATE ON order_items
FOR EACH ROW
WHEN NEW.quantity <= 0
BEGIN
  SELECT RAISE(ABORT, 'Order item quantity must be positive');
END;

-- Trigger for payment amount validation
CREATE TRIGGER IF NOT EXISTS trg_payments_amount_check
BEFORE INSERT ON payments
FOR EACH ROW
WHEN NEW.amount <= 0
BEGIN
  SELECT RAISE(ABORT, 'Payment amount must be positive');
END;

CREATE TRIGGER IF NOT EXISTS trg_payments_amount_update_check
BEFORE UPDATE ON payments
FOR EACH ROW
WHEN NEW.amount <= 0
BEGIN
  SELECT RAISE(ABORT, 'Payment amount must be positive');
END;

-- Trigger for transaction amount validation
CREATE TRIGGER IF NOT EXISTS trg_transactions_amount_check
BEFORE INSERT ON transactions
FOR EACH ROW
WHEN NEW.amount <= 0
BEGIN
  SELECT RAISE(ABORT, 'Transaction amount must be positive');
END;

CREATE TRIGGER IF NOT EXISTS trg_transactions_amount_update_check
BEFORE UPDATE ON transactions
FOR EACH ROW
WHEN NEW.amount <= 0
BEGIN
  SELECT RAISE(ABORT, 'Transaction amount must be positive');
END;

-- Trigger for product review rating validation
CREATE TRIGGER IF NOT EXISTS trg_product_reviews_rating_check
BEFORE INSERT ON product_reviews
FOR EACH ROW
WHEN NEW.rating < 1 OR NEW.rating > 5
BEGIN
  SELECT RAISE(ABORT, 'Product review rating must be between 1 and 5');
END;

CREATE TRIGGER IF NOT EXISTS trg_product_reviews_rating_update_check
BEFORE UPDATE ON product_reviews
FOR EACH ROW
WHEN NEW.rating < 1 OR NEW.rating > 5
BEGIN
  SELECT RAISE(ABORT, 'Product review rating must be between 1 and 5');
END;

-- Trigger for email format validation (basic check)
CREATE TRIGGER IF NOT EXISTS trg_users_email_check
BEFORE INSERT ON users
FOR EACH ROW
WHEN NEW.email NOT LIKE '%@%.%'
BEGIN
  SELECT RAISE(ABORT, 'Invalid email format');
END;

CREATE TRIGGER IF NOT EXISTS trg_users_email_update_check
BEFORE UPDATE ON users
FOR EACH ROW
WHEN NEW.email NOT LIKE '%@%.%'
BEGIN
  SELECT RAISE(ABORT, 'Invalid email format');
END;