import { test, expect } from '@playwright/test'

test.describe('Product Management', () => {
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

  test('should display products list', async ({ page }) => {
    // Mock products API
    await page.route('**/api/products', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          products: [
            {
              id: '1',
              name: 'Test Product 1',
              description: 'Description for product 1',
              price: 99.99,
              inventory: 10,
              status: 'ACTIVE',
              images: ['https://example.com/image1.jpg'],
            },
            {
              id: '2',
              name: 'Test Product 2',
              description: 'Description for product 2',
              price: 149.99,
              inventory: 5,
              status: 'ACTIVE',
              images: ['https://example.com/image2.jpg'],
            },
          ],
          total: 2,
          page: 1,
          limit: 10,
        }),
      })
    })

    await page.goto('/admin/products')

    // Check if products are displayed
    await expect(page.locator('text=Test Product 1')).toBeVisible()
    await expect(page.locator('text=Test Product 2')).toBeVisible()
    await expect(page.locator('text=$99.99')).toBeVisible()
    await expect(page.locator('text=$149.99')).toBeVisible()
  })

  test('should search products', async ({ page }) => {
    // Mock search API
    await page.route('**/api/products?search=laptop', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          products: [
            {
              id: '1',
              name: 'Gaming Laptop',
              description: 'High-performance gaming laptop',
              price: 1299.99,
              inventory: 3,
              status: 'ACTIVE',
              images: ['https://example.com/laptop.jpg'],
            },
          ],
          total: 1,
          page: 1,
          limit: 10,
        }),
      })
    })

    await page.goto('/admin/products')

    // Search for products
    await page.fill('input[placeholder="Search products..."]', 'laptop')
    await page.press('input[placeholder="Search products..."]', 'Enter')

    // Check search results
    await expect(page.locator('text=Gaming Laptop')).toBeVisible()
    await expect(page.locator('text=$1,299.99')).toBeVisible()
  })

  test('should filter products by status', async ({ page }) => {
    // Mock filter API
    await page.route('**/api/products?status=OUT_OF_STOCK', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          products: [
            {
              id: '3',
              name: 'Out of Stock Product',
              description: 'This product is out of stock',
              price: 79.99,
              inventory: 0,
              status: 'OUT_OF_STOCK',
              images: [],
            },
          ],
          total: 1,
          page: 1,
          limit: 10,
        }),
      })
    })

    await page.goto('/admin/products')

    // Filter by status
    await page.selectOption('select[name="status"]', 'OUT_OF_STOCK')

    // Check filtered results
    await expect(page.locator('text=Out of Stock Product')).toBeVisible()
    await expect(page.locator('text=Out of Stock')).toBeVisible()
  })

  test('should create a new product', async ({ page }) => {
    await page.goto('/admin/products')

    // Click "Add Product" button
    await page.click('text=Add Product')

    // Should navigate to create product page
    await expect(page).toHaveURL(/\/admin\/products\/create/)

    // Fill product form
    await page.fill('input[name="name"]', 'New Test Product')
    await page.fill('textarea[name="description"]', 'This is a new test product')
    await page.fill('input[name="price"]', '199.99')
    await page.fill('input[name="inventory"]', '15')
    await page.selectOption('select[name="status"]', 'ACTIVE')

    // Mock product creation API
    await page.route('**/api/products', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '4',
            name: 'New Test Product',
            description: 'This is a new test product',
            price: 199.99,
            inventory: 15,
            status: 'ACTIVE',
            images: [],
          }),
        })
      }
    })

    // Submit form
    await page.click('button[type="submit"]')

    // Should redirect to products list
    await expect(page).toHaveURL(/\/admin\/products/)
    await expect(page.locator('text=Product created successfully')).toBeVisible()
  })

  test('should edit an existing product', async ({ page }) => {
    // Mock product details API
    await page.route('**/api/products/1', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '1',
            name: 'Test Product 1',
            description: 'Description for product 1',
            price: 99.99,
            inventory: 10,
            status: 'ACTIVE',
            images: ['https://example.com/image1.jpg'],
          }),
        })
      }
    })

    await page.goto('/admin/products/1/edit')

    // Check if form is pre-filled
    await expect(page.locator('input[name="name"]')).toHaveValue('Test Product 1')
    await expect(page.locator('textarea[name="description"]')).toHaveValue('Description for product 1')
    await expect(page.locator('input[name="price"]')).toHaveValue('99.99')

    // Update product details
    await page.fill('input[name="name"]', 'Updated Test Product 1')
    await page.fill('input[name="price"]', '109.99')

    // Mock product update API
    await page.route('**/api/products/1', async (route) => {
      if (route.request().method() === 'PUT') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '1',
            name: 'Updated Test Product 1',
            description: 'Description for product 1',
            price: 109.99,
            inventory: 10,
            status: 'ACTIVE',
            images: ['https://example.com/image1.jpg'],
          }),
        })
      }
    })

    // Submit form
    await page.click('button[type="submit"]')

    // Should redirect to products list
    await expect(page).toHaveURL(/\/admin\/products/)
    await expect(page.locator('text=Product updated successfully')).toBeVisible()
  })

  test('should delete a product', async ({ page }) => {
    // Mock products list API
    await page.route('**/api/products', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          products: [
            {
              id: '1',
              name: 'Test Product 1',
              description: 'Description for product 1',
              price: 99.99,
              inventory: 10,
              status: 'ACTIVE',
              images: ['https://example.com/image1.jpg'],
            },
          ],
          total: 1,
          page: 1,
          limit: 10,
        }),
      })
    })

    await page.goto('/admin/products')

    // Click delete button
    await page.click('[data-testid="delete-product-1"]')

    // Confirm deletion in modal
    await expect(page.locator('text=Are you sure you want to delete this product?')).toBeVisible()

    // Mock delete API
    await page.route('**/api/products/1', async (route) => {
      if (route.request().method() === 'DELETE') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true }),
        })
      }
    })

    await page.click('button:has-text("Delete")')

    // Should show success message
    await expect(page.locator('text=Product deleted successfully')).toBeVisible()
  })

  test('should handle product image upload', async ({ page }) => {
    await page.goto('/admin/products/create')

    // Mock image upload API
    await page.route('**/api/upload', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          url: 'https://example.com/uploaded-image.jpg',
          publicId: 'products/uploaded-image',
        }),
      })
    })

    // Upload image
    const fileInput = page.locator('input[type="file"]')
    await fileInput.setInputFiles({
      name: 'test-image.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('fake-image-data'),
    })

    // Check if image preview is shown
    await expect(page.locator('img[src*="uploaded-image.jpg"]')).toBeVisible()
  })

  test('should validate product form', async ({ page }) => {
    await page.goto('/admin/products/create')

    // Try to submit empty form
    await page.click('button[type="submit"]')

    // Check validation errors
    await expect(page.locator('text=Product name is required')).toBeVisible()
    await expect(page.locator('text=Description is required')).toBeVisible()
    await expect(page.locator('text=Price is required')).toBeVisible()
    await expect(page.locator('text=Inventory is required')).toBeVisible()
  })

  test('should handle inventory management', async ({ page }) => {
    // Mock product with low inventory
    await page.route('**/api/products', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          products: [
            {
              id: '1',
              name: 'Low Stock Product',
              description: 'This product has low stock',
              price: 99.99,
              inventory: 2,
              status: 'ACTIVE',
              images: [],
            },
          ],
          total: 1,
          page: 1,
          limit: 10,
        }),
      })
    })

    await page.goto('/admin/products')

    // Check low stock warning
    await expect(page.locator('text=Low Stock')).toBeVisible()
    await expect(page.locator('[data-testid="low-stock-warning"]')).toBeVisible()

    // Click on inventory adjustment
    await page.click('[data-testid="adjust-inventory-1"]')

    // Adjust inventory
    await page.fill('input[name="adjustment"]', '10')
    await page.selectOption('select[name="type"]', 'increase')

    // Mock inventory update API
    await page.route('**/api/products/1/inventory', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '1',
          inventory: 12,
        }),
      })
    })

    await page.click('button:has-text("Update Inventory")')

    // Should show success message
    await expect(page.locator('text=Inventory updated successfully')).toBeVisible()
  })

  test('should handle bulk operations', async ({ page }) => {
    // Mock products list
    await page.route('**/api/products', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          products: [
            {
              id: '1',
              name: 'Product 1',
              price: 99.99,
              inventory: 10,
              status: 'ACTIVE',
            },
            {
              id: '2',
              name: 'Product 2',
              price: 149.99,
              inventory: 5,
              status: 'ACTIVE',
            },
          ],
          total: 2,
          page: 1,
          limit: 10,
        }),
      })
    })

    await page.goto('/admin/products')

    // Select multiple products
    await page.check('input[data-testid="select-product-1"]')
    await page.check('input[data-testid="select-product-2"]')

    // Bulk action dropdown should be visible
    await expect(page.locator('select[name="bulkAction"]')).toBeVisible()

    // Select bulk action
    await page.selectOption('select[name="bulkAction"]', 'deactivate')

    // Mock bulk update API
    await page.route('**/api/products/bulk', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          updated: 2,
          message: '2 products updated successfully',
        }),
      })
    })

    await page.click('button:has-text("Apply")')

    // Should show success message
    await expect(page.locator('text=2 products updated successfully')).toBeVisible()
  })

  test('should handle product categories', async ({ page }) => {
    await page.goto('/admin/products/create')

    // Mock categories API
    await page.route('**/api/categories', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: '1', name: 'Electronics' },
          { id: '2', name: 'Clothing' },
          { id: '3', name: 'Books' },
        ]),
      })
    })

    // Check if categories are loaded
    await expect(page.locator('select[name="categoryId"]')).toBeVisible()
    await expect(page.locator('option:has-text("Electronics")')).toBeVisible()
    await expect(page.locator('option:has-text("Clothing")')).toBeVisible()
    await expect(page.locator('option:has-text("Books")')).toBeVisible()

    // Select a category
    await page.selectOption('select[name="categoryId"]', '1')
  })
})