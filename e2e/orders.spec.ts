import { test, expect } from '@playwright/test'

test.describe('Order Management', () => {
  test.beforeEach(async ({ page }) => {
    // Mock authentication
    await page.addInitScript(() => {
      window.localStorage.setItem('auth-token', 'mock-admin-token')
    })
    
    // Mock session for admin user
    await page.route('**/api/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: '1',
            email: 'admin@example.com',
            name: 'Admin User',
            role: 'ADMIN',
          },
        }),
      })
    })
  })

  test('should display orders list', async ({ page }) => {
    // Mock orders API
    await page.route('**/api/orders', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          orders: [
            {
              id: '1',
              orderNumber: 'ORD-001',
              status: 'PENDING',
              total: 199.99,
              createdAt: '2024-01-15T10:00:00Z',
              user: {
                name: 'John Doe',
                email: 'john@example.com',
              },
              items: [
                {
                  id: '1',
                  quantity: 2,
                  price: 99.99,
                  product: {
                    name: 'Test Product',
                  },
                },
              ],
            },
            {
              id: '2',
              orderNumber: 'ORD-002',
              status: 'SHIPPED',
              total: 299.99,
              createdAt: '2024-01-14T15:30:00Z',
              user: {
                name: 'Jane Smith',
                email: 'jane@example.com',
              },
              items: [
                {
                  id: '2',
                  quantity: 1,
                  price: 299.99,
                  product: {
                    name: 'Premium Product',
                  },
                },
              ],
            },
          ],
          total: 2,
          page: 1,
          limit: 10,
        }),
      })
    })

    await page.goto('/admin/orders')

    // Check if orders are displayed
    await expect(page.locator('text=ORD-001')).toBeVisible()
    await expect(page.locator('text=ORD-002')).toBeVisible()
    await expect(page.locator('text=John Doe')).toBeVisible()
    await expect(page.locator('text=Jane Smith')).toBeVisible()
    await expect(page.locator('text=$199.99')).toBeVisible()
    await expect(page.locator('text=$299.99')).toBeVisible()
  })

  test('should filter orders by status', async ({ page }) => {
    // Mock filtered orders API
    await page.route('**/api/orders?status=PENDING', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          orders: [
            {
              id: '1',
              orderNumber: 'ORD-001',
              status: 'PENDING',
              total: 199.99,
              createdAt: '2024-01-15T10:00:00Z',
              user: {
                name: 'John Doe',
                email: 'john@example.com',
              },
              items: [],
            },
          ],
          total: 1,
          page: 1,
          limit: 10,
        }),
      })
    })

    await page.goto('/admin/orders')

    // Filter by status
    await page.selectOption('select[name="status"]', 'PENDING')

    // Check filtered results
    await expect(page.locator('text=ORD-001')).toBeVisible()
    await expect(page.locator('text=PENDING')).toBeVisible()
  })

  test('should search orders by order number', async ({ page }) => {
    // Mock search API
    await page.route('**/api/orders?search=ORD-001', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          orders: [
            {
              id: '1',
              orderNumber: 'ORD-001',
              status: 'PENDING',
              total: 199.99,
              createdAt: '2024-01-15T10:00:00Z',
              user: {
                name: 'John Doe',
                email: 'john@example.com',
              },
              items: [],
            },
          ],
          total: 1,
          page: 1,
          limit: 10,
        }),
      })
    })

    await page.goto('/admin/orders')

    // Search for order
    await page.fill('input[placeholder="Search orders..."]', 'ORD-001')
    await page.press('input[placeholder="Search orders..."]', 'Enter')

    // Check search results
    await expect(page.locator('text=ORD-001')).toBeVisible()
  })

  test('should view order details', async ({ page }) => {
    // Mock order details API
    await page.route('**/api/orders/1', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '1',
          orderNumber: 'ORD-001',
          status: 'PENDING',
          total: 199.99,
          subtotal: 179.99,
          tax: 20.00,
          shipping: 0.00,
          createdAt: '2024-01-15T10:00:00Z',
          updatedAt: '2024-01-15T10:00:00Z',
          user: {
            id: '1',
            name: 'John Doe',
            email: 'john@example.com',
          },
          shippingAddress: {
            street: '123 Main St',
            city: 'New York',
            state: 'NY',
            zipCode: '10001',
            country: 'USA',
          },
          billingAddress: {
            street: '123 Main St',
            city: 'New York',
            state: 'NY',
            zipCode: '10001',
            country: 'USA',
          },
          items: [
            {
              id: '1',
              quantity: 2,
              price: 89.99,
              product: {
                id: '1',
                name: 'Test Product',
                images: ['https://example.com/image.jpg'],
              },
            },
          ],
          payments: [
            {
              id: '1',
              amount: 199.99,
              status: 'PENDING',
              method: 'CREDIT_CARD',
              createdAt: '2024-01-15T10:00:00Z',
            },
          ],
        }),
      })
    })

    await page.goto('/admin/orders/1')

    // Check order details
    await expect(page.locator('text=ORD-001')).toBeVisible()
    await expect(page.locator('text=John Doe')).toBeVisible()
    await expect(page.locator('text=john@example.com')).toBeVisible()
    await expect(page.locator('text=123 Main St')).toBeVisible()
    await expect(page.locator('text=Test Product')).toBeVisible()
    await expect(page.locator('text=$199.99')).toBeVisible()
  })

  test('should update order status', async ({ page }) => {
    // Mock order details API
    await page.route('**/api/orders/1', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '1',
            orderNumber: 'ORD-001',
            status: 'PENDING',
            total: 199.99,
            user: { name: 'John Doe', email: 'john@example.com' },
            items: [],
          }),
        })
      }
    })

    await page.goto('/admin/orders/1')

    // Update order status
    await page.selectOption('select[name="status"]', 'PROCESSING')

    // Mock status update API
    await page.route('**/api/orders/1/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '1',
          status: 'PROCESSING',
          message: 'Order status updated successfully',
        }),
      })
    })

    await page.click('button:has-text("Update Status")')

    // Should show success message
    await expect(page.locator('text=Order status updated successfully')).toBeVisible()
  })

  test('should add tracking information', async ({ page }) => {
    // Mock order details API
    await page.route('**/api/orders/1', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '1',
            orderNumber: 'ORD-001',
            status: 'SHIPPED',
            total: 199.99,
            user: { name: 'John Doe', email: 'john@example.com' },
            items: [],
            tracking: null,
          }),
        })
      }
    })

    await page.goto('/admin/orders/1')

    // Add tracking information
    await page.click('button:has-text("Add Tracking")')
    await page.fill('input[name="trackingNumber"]', 'TRK123456789')
    await page.selectOption('select[name="carrier"]', 'UPS')

    // Mock tracking update API
    await page.route('**/api/orders/1/tracking', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '1',
          trackingNumber: 'TRK123456789',
          carrier: 'UPS',
          message: 'Tracking information added successfully',
        }),
      })
    })

    await page.click('button:has-text("Save Tracking")')

    // Should show success message
    await expect(page.locator('text=Tracking information added successfully')).toBeVisible()
    await expect(page.locator('text=TRK123456789')).toBeVisible()
  })

  test('should process refund', async ({ page }) => {
    // Mock order details API
    await page.route('**/api/orders/1', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '1',
            orderNumber: 'ORD-001',
            status: 'DELIVERED',
            total: 199.99,
            user: { name: 'John Doe', email: 'john@example.com' },
            items: [
              {
                id: '1',
                quantity: 2,
                price: 89.99,
                product: { name: 'Test Product' },
              },
            ],
            payments: [
              {
                id: '1',
                amount: 199.99,
                status: 'COMPLETED',
                method: 'CREDIT_CARD',
              },
            ],
          }),
        })
      }
    })

    await page.goto('/admin/orders/1')

    // Process refund
    await page.click('button:has-text("Process Refund")')
    await page.fill('input[name="refundAmount"]', '199.99')
    await page.fill('textarea[name="refundReason"]', 'Customer requested refund')

    // Mock refund API
    await page.route('**/api/orders/1/refund', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '1',
          refundId: 'REF123456',
          amount: 199.99,
          status: 'PROCESSING',
          message: 'Refund processed successfully',
        }),
      })
    })

    await page.click('button:has-text("Process Refund")')

    // Should show success message
    await expect(page.locator('text=Refund processed successfully')).toBeVisible()
  })

  test('should handle order cancellation', async ({ page }) => {
    // Mock order details API
    await page.route('**/api/orders/1', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '1',
            orderNumber: 'ORD-001',
            status: 'PENDING',
            total: 199.99,
            user: { name: 'John Doe', email: 'john@example.com' },
            items: [],
          }),
        })
      }
    })

    await page.goto('/admin/orders/1')

    // Cancel order
    await page.click('button:has-text("Cancel Order")')

    // Confirm cancellation
    await expect(page.locator('text=Are you sure you want to cancel this order?')).toBeVisible()

    // Mock cancellation API
    await page.route('**/api/orders/1/cancel', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '1',
          status: 'CANCELLED',
          message: 'Order cancelled successfully',
        }),
      })
    })

    await page.click('button:has-text("Confirm Cancellation")')

    // Should show success message
    await expect(page.locator('text=Order cancelled successfully')).toBeVisible()
  })

  test('should export orders', async ({ page }) => {
    await page.goto('/admin/orders')

    // Mock export API
    await page.route('**/api/orders/export', async (route) => {
      await route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'text/csv',
          'Content-Disposition': 'attachment; filename="orders.csv"',
        },
        body: 'Order Number,Customer,Status,Total,Date\nORD-001,John Doe,PENDING,$199.99,2024-01-15',
      })
    })

    // Start download
    const downloadPromise = page.waitForEvent('download')
    await page.click('button:has-text("Export Orders")')
    const download = await downloadPromise

    // Check download
    expect(download.suggestedFilename()).toBe('orders.csv')
  })

  test('should handle bulk order operations', async ({ page }) => {
    // Mock orders list
    await page.route('**/api/orders', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          orders: [
            {
              id: '1',
              orderNumber: 'ORD-001',
              status: 'PENDING',
              total: 199.99,
              user: { name: 'John Doe' },
            },
            {
              id: '2',
              orderNumber: 'ORD-002',
              status: 'PENDING',
              total: 299.99,
              user: { name: 'Jane Smith' },
            },
          ],
          total: 2,
          page: 1,
          limit: 10,
        }),
      })
    })

    await page.goto('/admin/orders')

    // Select multiple orders
    await page.check('input[data-testid="select-order-1"]')
    await page.check('input[data-testid="select-order-2"]')

    // Bulk action dropdown should be visible
    await expect(page.locator('select[name="bulkAction"]')).toBeVisible()

    // Select bulk action
    await page.selectOption('select[name="bulkAction"]', 'mark-processing')

    // Mock bulk update API
    await page.route('**/api/orders/bulk', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          updated: 2,
          message: '2 orders updated successfully',
        }),
      })
    })

    await page.click('button:has-text("Apply")')

    // Should show success message
    await expect(page.locator('text=2 orders updated successfully')).toBeVisible()
  })

  test('should display order analytics', async ({ page }) => {
    // Mock analytics API
    await page.route('**/api/orders/analytics', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          totalOrders: 150,
          totalRevenue: 25000.00,
          averageOrderValue: 166.67,
          pendingOrders: 12,
          processingOrders: 8,
          shippedOrders: 25,
          deliveredOrders: 100,
          cancelledOrders: 5,
          monthlyTrend: [
            { month: 'Jan', orders: 45, revenue: 7500 },
            { month: 'Feb', orders: 52, revenue: 8600 },
            { month: 'Mar', orders: 53, revenue: 8900 },
          ],
        }),
      })
    })

    await page.goto('/admin/orders/analytics')

    // Check analytics display
    await expect(page.locator('text=150')).toBeVisible() // Total orders
    await expect(page.locator('text=$25,000.00')).toBeVisible() // Total revenue
    await expect(page.locator('text=$166.67')).toBeVisible() // Average order value
    await expect(page.locator('text=12')).toBeVisible() // Pending orders
  })

  test('should handle order notes', async ({ page }) => {
    // Mock order details API
    await page.route('**/api/orders/1', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '1',
            orderNumber: 'ORD-001',
            status: 'PENDING',
            total: 199.99,
            user: { name: 'John Doe', email: 'john@example.com' },
            items: [],
            notes: [
              {
                id: '1',
                content: 'Customer requested expedited shipping',
                createdAt: '2024-01-15T10:00:00Z',
                author: { name: 'Admin User' },
              },
            ],
          }),
        })
      }
    })

    await page.goto('/admin/orders/1')

    // Check existing notes
    await expect(page.locator('text=Customer requested expedited shipping')).toBeVisible()

    // Add new note
    await page.fill('textarea[name="newNote"]', 'Order confirmed with customer')

    // Mock add note API
    await page.route('**/api/orders/1/notes', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '2',
          content: 'Order confirmed with customer',
          createdAt: '2024-01-15T11:00:00Z',
          author: { name: 'Admin User' },
        }),
      })
    })

    await page.click('button:has-text("Add Note")')

    // Should show new note
    await expect(page.locator('text=Order confirmed with customer')).toBeVisible()
  })
})