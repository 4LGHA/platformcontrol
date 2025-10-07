-- Database Integrity Check Script
-- This script performs various checks to ensure data consistency and integrity

-- Check for orphaned records
.mode column
.headers on

-- Check for users without profiles
SELECT 'Orphaned Users (no profile)' as check_type, COUNT(*) as count
FROM users u
LEFT JOIN user_profiles up ON u.id = up.userId
WHERE up.userId IS NULL;

-- Check for orders without customers
SELECT 'Orphaned Orders (no customer)' as check_type, COUNT(*) as count
FROM orders o
LEFT JOIN users u ON o.customerId = u.id
WHERE u.id IS NULL;

-- Check for order items without valid orders
SELECT 'Orphaned Order Items (no order)' as check_type, COUNT(*) as count
FROM order_items oi
LEFT JOIN orders o ON oi.orderId = o.id
WHERE o.id IS NULL;

-- Check for order items without valid products
SELECT 'Orphaned Order Items (no product)' as check_type, COUNT(*) as count
FROM order_items oi
LEFT JOIN products p ON oi.productId = p.id
WHERE p.id IS NULL;

-- Check for products without valid vendors
SELECT 'Orphaned Products (no vendor)' as check_type, COUNT(*) as count
FROM products p
LEFT JOIN users u ON p.vendorId = u.id
WHERE u.id IS NULL OR u.role != 'VENDOR';

-- Check for products without valid categories
SELECT 'Orphaned Products (no category)' as check_type, COUNT(*) as count
FROM products p
LEFT JOIN categories c ON p.categoryId = c.id
WHERE c.id IS NULL;

-- Check for payments without valid orders
SELECT 'Orphaned Payments (no order)' as check_type, COUNT(*) as count
FROM payments pay
LEFT JOIN orders o ON pay.orderId = o.id
WHERE o.id IS NULL;

-- Check for transactions without valid payments or payouts
SELECT 'Orphaned Transactions (no payment/payout)' as check_type, COUNT(*) as count
FROM transactions t
LEFT JOIN payments pay ON t.paymentId = pay.id
LEFT JOIN payouts payout ON t.payoutId = payout.id
WHERE pay.id IS NULL AND payout.id IS NULL;

-- Check for negative prices
SELECT 'Products with negative prices' as check_type, COUNT(*) as count
FROM products
WHERE price < 0;

-- Check for negative quantities
SELECT 'Products with negative quantities' as check_type, COUNT(*) as count
FROM products
WHERE quantity < 0;

-- Check for orders with zero or negative totals
SELECT 'Orders with invalid totals' as check_type, COUNT(*) as count
FROM orders
WHERE total <= 0;

-- Check for invalid email formats
SELECT 'Users with invalid emails' as check_type, COUNT(*) as count
FROM users
WHERE email NOT LIKE '%@%.%' OR email IS NULL OR email = '';

-- Check for duplicate emails
SELECT 'Duplicate email addresses' as check_type, COUNT(*) - COUNT(DISTINCT email) as count
FROM users
WHERE email IS NOT NULL;

-- Check for product reviews with invalid ratings
SELECT 'Reviews with invalid ratings' as check_type, COUNT(*) as count
FROM product_reviews
WHERE rating < 1 OR rating > 5;

-- Check for orders with mismatched totals (order total vs sum of items)
SELECT 'Orders with mismatched totals' as check_type, COUNT(*) as count
FROM orders o
LEFT JOIN (
    SELECT orderId, SUM(quantity * unitPrice) as calculated_total
    FROM order_items
    GROUP BY orderId
) oi ON o.id = oi.orderId
WHERE ABS(o.subtotal - COALESCE(oi.calculated_total, 0)) > 0.01;

-- Check for sessions without valid users
SELECT 'Orphaned Sessions (no user)' as check_type, COUNT(*) as count
FROM sessions s
LEFT JOIN users u ON s.userId = u.id
WHERE u.id IS NULL;

-- Check for accounts without valid users
SELECT 'Orphaned Accounts (no user)' as check_type, COUNT(*) as count
FROM accounts a
LEFT JOIN users u ON a.userId = u.id
WHERE u.id IS NULL;

-- Check for expired sessions that are still active
SELECT 'Expired active sessions' as check_type, COUNT(*) as count
FROM sessions
WHERE expires < datetime('now') AND expires IS NOT NULL;

-- Check for subscriptions without valid users
SELECT 'Orphaned Subscriptions (no user)' as check_type, COUNT(*) as count
FROM subscriptions s
LEFT JOIN users u ON s.userId = u.id
WHERE u.id IS NULL;

-- Check for subscriptions without valid plans
SELECT 'Orphaned Subscriptions (no plan)' as check_type, COUNT(*) as count
FROM subscriptions s
LEFT JOIN subscription_plans sp ON s.planId = sp.id
WHERE sp.id IS NULL;

-- Check for disputes without valid orders
SELECT 'Orphaned Disputes (no order)' as check_type, COUNT(*) as count
FROM disputes d
LEFT JOIN orders o ON d.orderId = o.id
WHERE o.id IS NULL;

-- Check for dispute messages without valid disputes
SELECT 'Orphaned Dispute Messages (no dispute)' as check_type, COUNT(*) as count
FROM dispute_messages dm
LEFT JOIN disputes d ON dm.disputeId = d.id
WHERE d.id IS NULL;

-- Check for notifications without valid users
SELECT 'Orphaned Notifications (no user)' as check_type, COUNT(*) as count
FROM notifications n
LEFT JOIN users u ON n.userId = u.id
WHERE u.id IS NULL;

-- Summary of all checks
SELECT '=== INTEGRITY CHECK SUMMARY ===' as summary;
SELECT 'Total Users' as metric, COUNT(*) as value FROM users;
SELECT 'Total Products' as metric, COUNT(*) as value FROM products;
SELECT 'Total Orders' as metric, COUNT(*) as value FROM orders;
SELECT 'Total Order Items' as metric, COUNT(*) as value FROM order_items;
SELECT 'Total Payments' as metric, COUNT(*) as value FROM payments;
SELECT 'Total Transactions' as metric, COUNT(*) as value FROM transactions;