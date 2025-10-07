import { test, expect } from '@playwright/test'

test.describe('Checkout Workflow', () => {
  test.beforeEach(async ({ page }) => {
    // Mock authentication for customer
    await page.addInitScript(() => {
      window.localStorage.setItem('auth-token', 'mock-customer-token')
    })
    
    // Mock session for customer user
    await page.route('**/api/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: '2',
            email: 'customer@example.com',
            name: 'Customer User',
            role: 'CUSTOMER',
          },
        }),
      })
    })

    // Mock cart API
    await page.route('**/api/cart', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '1',
          items: [
            {
              id: '1',
              quantity: 2,
              product: {
                id: '1',
                name: 'Test Product 1',
                price: 99.99,
                images: ['https://example.com/image1.jpg'],
                inventory: 10,
              },
            },
            {
              id: '2',
              quantity: 1,
              product: {
                id: '2',
                name: 'Test Product 2',
                price: 149.99,
                images: ['https://example.com/image2.jpg'],
                inventory: 5,
              },
            },
          ],
          subtotal: 349.97,
          tax: 35.00,
          shipping: 10.00,
          total: 394.97,
        }),
      })
    })
  })

  test('should display cart items and totals', async ({ page }) => {
    await page.goto('/checkout')

    // Check cart items
    await expect(page.locator('text=Test Product 1')).toBeVisible()
    await expect(page.locator('text=Test Product 2')).toBeVisible()
    await expect(page.locator('text=Quantity: 2')).toBeVisible()
    await expect(page.locator('text=Quantity: 1')).toBeVisible()

    // Check totals
    await expect(page.locator('text=Subtotal: $349.97')).toBeVisible()
    await expect(page.locator('text=Tax: $35.00')).toBeVisible()
    await expect(page.locator('text=Shipping: $10.00')).toBeVisible()
    await expect(page.locator('text=Total: $394.97')).toBeVisible()
  })

  test('should complete full checkout process', async ({ page }) => {
    await page.goto('/checkout')

    // Step 1: Shipping Information
    await page.fill('input[name="firstName"]', 'John')
    await page.fill('input[name="lastName"]', 'Doe')
    await page.fill('input[name="email"]', 'john@example.com')
    await page.fill('input[name="phone"]', '+1234567890')
    await page.fill('input[name="address"]', '123 Main St')
    await page.fill('input[name="city"]', 'New York')
    await page.selectOption('select[name="state"]', 'NY')
    await page.fill('input[name="zipCode"]', '10001')
    await page.selectOption('select[name="country"]', 'US')

    await page.click('button:has-text("Continue to Shipping")')

    // Step 2: Shipping Method
    await expect(page.locator('text=Select Shipping Method')).toBeVisible()
    await page.check('input[value="standard"]')
    await expect(page.locator('text=Standard Shipping (5-7 days) - $10.00')).toBeVisible()

    await page.click('button:has-text("Continue to Payment")')

    // Step 3: Payment Information
    await expect(page.locator('text=Payment Information')).toBeVisible()
    
    // Mock Stripe Elements
    await page.addInitScript(() => {
      window.Stripe = () => ({
        elements: () => ({
          create: () => ({
            mount: () => {},
            on: () => {},
            unmount: () => {},
          }),
        }),
        confirmCardPayment: () => Promise.resolve({
          paymentIntent: {
            status: 'succeeded',
            id: 'pi_test_123',
          },
        }),
      })
    })

    // Fill payment form
    await page.fill('input[name="cardholderName"]', 'John Doe')
    
    // Mock payment intent creation
    await page.route('**/api/payments/create-intent', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          clientSecret: 'pi_test_123_secret_test',
          paymentIntentId: 'pi_test_123',
        }),
      })
    })

    // Check billing address same as shipping
    await page.check('input[name="sameAsShipping"]')

    await page.click('button:has-text("Review Order")')

    // Step 4: Order Review
    await expect(page.locator('text=Review Your Order')).toBeVisible()
    
    // Verify all information is displayed
    await expect(page.locator('text=John Doe')).toBeVisible()
    await expect(page.locator('text=123 Main St')).toBeVisible()
    await expect(page.locator('text=New York, NY 10001')).toBeVisible()
    await expect(page.locator('text=Standard Shipping')).toBeVisible()
    await expect(page.locator('text=Test Product 1')).toBeVisible()
    await expect(page.locator('text=Test Product 2')).toBeVisible()
    await expect(page.locator('text=Total: $394.97')).toBeVisible()

    // Mock order creation
    await page.route('**/api/orders', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '1',
            orderNumber: 'ORD-001',
            status: 'PENDING',
            total: 394.97,
            paymentIntentId: 'pi_test_123',
          }),
        })
      }
    })

    // Place order
    await page.click('button:has-text("Place Order")')

    // Should redirect to success page
    await expect(page).toHaveURL(/\/checkout\/success/)
    await expect(page.locator('text=Order Placed Successfully!')).toBeVisible()
    await expect(page.locator('text=ORD-001')).toBeVisible()
  })

  test('should validate shipping information', async ({ page }) => {
    await page.goto('/checkout')

    // Try to continue without filling required fields
    await page.click('button:has-text("Continue to Shipping")')

    // Check validation errors
    await expect(page.locator('text=First name is required')).toBeVisible()
    await expect(page.locator('text=Last name is required')).toBeVisible()
    await expect(page.locator('text=Email is required')).toBeVisible()
    await expect(page.locator('text=Address is required')).toBeVisible()
    await expect(page.locator('text=City is required')).toBeVisible()
    await expect(page.locator('text=ZIP code is required')).toBeVisible()
  })

  test('should validate email format', async ({ page }) => {
    await page.goto('/checkout')

    // Fill invalid email
    await page.fill('input[name="email"]', 'invalid-email')
    await page.click('button:has-text("Continue to Shipping")')

    // Check email validation error
    await expect(page.locator('text=Please enter a valid email address')).toBeVisible()
  })

  test('should calculate shipping costs', async ({ page }) => {
    await page.goto('/checkout')

    // Fill shipping information
    await page.fill('input[name="firstName"]', 'John')
    await page.fill('input[name="lastName"]', 'Doe')
    await page.fill('input[name="email"]', 'john@example.com')
    await page.fill('input[name="address"]', '123 Main St')
    await page.fill('input[name="city"]', 'New York')
    await page.selectOption('select[name="state"]', 'NY')
    await page.fill('input[name="zipCode"]', '10001')
    await page.selectOption('select[name="country"]', 'US')

    // Mock shipping calculation
    await page.route('**/api/shipping/calculate', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          methods: [
            {
              id: 'standard',
              name: 'Standard Shipping',
              description: '5-7 business days',
              cost: 10.00,
            },
            {
              id: 'express',
              name: 'Express Shipping',
              description: '2-3 business days',
              cost: 25.00,
            },
            {
              id: 'overnight',
              name: 'Overnight Shipping',
              description: 'Next business day',
              cost: 50.00,
            },
          ],
        }),
      })
    })

    await page.click('button:has-text("Continue to Shipping")')

    // Check shipping options
    await expect(page.locator('text=Standard Shipping')).toBeVisible()
    await expect(page.locator('text=Express Shipping')).toBeVisible()
    await expect(page.locator('text=Overnight Shipping')).toBeVisible()
    await expect(page.locator('text=$10.00')).toBeVisible()
    await expect(page.locator('text=$25.00')).toBeVisible()
    await expect(page.locator('text=$50.00')).toBeVisible()
  })

  test('should update totals when shipping method changes', async ({ page }) => {
    await page.goto('/checkout')

    // Fill shipping information and continue
    await page.fill('input[name="firstName"]', 'John')
    await page.fill('input[name="lastName"]', 'Doe')
    await page.fill('input[name="email"]', 'john@example.com')
    await page.fill('input[name="address"]', '123 Main St')
    await page.fill('input[name="city"]', 'New York')
    await page.selectOption('select[name="state"]', 'NY')
    await page.fill('input[name="zipCode"]', '10001')
    await page.selectOption('select[name="country"]', 'US')

    await page.click('button:has-text("Continue to Shipping")')

    // Select express shipping
    await page.check('input[value="express"]')

    // Mock updated cart totals
    await page.route('**/api/cart/update-shipping', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          subtotal: 349.97,
          tax: 35.00,
          shipping: 25.00,
          total: 409.97,
        }),
      })
    })

    // Check updated totals
    await expect(page.locator('text=Shipping: $25.00')).toBeVisible()
    await expect(page.locator('text=Total: $409.97')).toBeVisible()
  })

  test('should handle payment errors', async ({ page }) => {
    await page.goto('/checkout')

    // Complete shipping and payment steps
    await page.fill('input[name="firstName"]', 'John')
    await page.fill('input[name="lastName"]', 'Doe')
    await page.fill('input[name="email"]', 'john@example.com')
    await page.fill('input[name="address"]', '123 Main St')
    await page.fill('input[name="city"]', 'New York')
    await page.selectOption('select[name="state"]', 'NY')
    await page.fill('input[name="zipCode"]', '10001')
    await page.selectOption('select[name="country"]', 'US')

    await page.click('button:has-text("Continue to Shipping")')
    await page.check('input[value="standard"]')
    await page.click('button:has-text("Continue to Payment")')

    // Mock payment intent creation error
    await page.route('**/api/payments/create-intent', async (route) => {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'Your card was declined.',
        }),
      })
    })

    await page.fill('input[name="cardholderName"]', 'John Doe')
    await page.click('button:has-text("Review Order")')

    // Should show payment error
    await expect(page.locator('text=Your card was declined.')).toBeVisible()
  })

  test('should apply discount codes', async ({ page }) => {
    await page.goto('/checkout')

    // Apply discount code
    await page.fill('input[name="discountCode"]', 'SAVE10')

    // Mock discount validation
    await page.route('**/api/discounts/validate', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          valid: true,
          code: 'SAVE10',
          type: 'percentage',
          value: 10,
          discount: 34.99,
        }),
      })
    })

    await page.click('button:has-text("Apply")')

    // Check discount applied
    await expect(page.locator('text=Discount (SAVE10): -$34.99')).toBeVisible()
    await expect(page.locator('text=Total: $359.98')).toBeVisible()
  })

  test('should handle invalid discount codes', async ({ page }) => {
    await page.goto('/checkout')

    // Apply invalid discount code
    await page.fill('input[name="discountCode"]', 'INVALID')

    // Mock discount validation error
    await page.route('**/api/discounts/validate', async (route) => {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          valid: false,
          error: 'Invalid discount code',
        }),
      })
    })

    await page.click('button:has-text("Apply")')

    // Check error message
    await expect(page.locator('text=Invalid discount code')).toBeVisible()
  })

  test('should save shipping address for future use', async ({ page }) => {
    await page.goto('/checkout')

    // Fill shipping information
    await page.fill('input[name="firstName"]', 'John')
    await page.fill('input[name="lastName"]', 'Doe')
    await page.fill('input[name="email"]', 'john@example.com')
    await page.fill('input[name="address"]', '123 Main St')
    await page.fill('input[name="city"]', 'New York')
    await page.selectOption('select[name="state"]', 'NY')
    await page.fill('input[name="zipCode"]', '10001')
    await page.selectOption('select[name="country"]', 'US')

    // Check save address option
    await page.check('input[name="saveAddress"]')

    // Mock address save
    await page.route('**/api/users/addresses', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '1',
            firstName: 'John',
            lastName: 'Doe',
            address: '123 Main St',
            city: 'New York',
            state: 'NY',
            zipCode: '10001',
            country: 'US',
          }),
        })
      }
    })

    await page.click('button:has-text("Continue to Shipping")')

    // Should show success message
    await expect(page.locator('text=Address saved successfully')).toBeVisible()
  })

  test('should handle inventory check during checkout', async ({ page }) => {
    // Mock cart with item that becomes out of stock
    await page.route('**/api/cart', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '1',
          items: [
            {
              id: '1',
              quantity: 2,
              product: {
                id: '1',
                name: 'Test Product 1',
                price: 99.99,
                images: ['https://example.com/image1.jpg'],
                inventory: 1, // Only 1 left, but cart has 2
              },
            },
          ],
          subtotal: 199.98,
          tax: 20.00,
          shipping: 10.00,
          total: 229.98,
        }),
      })
    })

    await page.goto('/checkout')

    // Should show inventory warning
    await expect(page.locator('text=Only 1 item(s) available')).toBeVisible()
    await expect(page.locator('button:has-text("Update Quantity")')).toBeVisible()

    // Update quantity
    await page.click('button:has-text("Update Quantity")')

    // Should update cart and totals
    await expect(page.locator('text=Quantity: 1')).toBeVisible()
  })

  test('should handle guest checkout', async ({ page }) => {
    // Mock no session (guest user)
    await page.route('**/api/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({}),
      })
    })

    await page.goto('/checkout')

    // Should show guest checkout option
    await expect(page.locator('text=Continue as Guest')).toBeVisible()
    await expect(page.locator('text=Sign In')).toBeVisible()

    // Continue as guest
    await page.click('button:has-text("Continue as Guest")')

    // Should proceed to shipping form
    await expect(page.locator('input[name="firstName"]')).toBeVisible()
    await expect(page.locator('input[name="email"]')).toBeVisible()
  })

  test('should handle checkout session timeout', async ({ page }) => {
    await page.goto('/checkout')

    // Mock session expiration
    await page.route('**/api/auth/session', async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'Session expired',
        }),
      })
    })

    // Try to continue checkout
    await page.fill('input[name="firstName"]', 'John')
    await page.click('button:has-text("Continue to Shipping")')

    // Should redirect to login
    await expect(page).toHaveURL(/\/auth\/login/)
    await expect(page.locator('text=Please sign in to continue')).toBeVisible()
  })
})