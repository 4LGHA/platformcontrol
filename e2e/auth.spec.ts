import { test, expect } from '@playwright/test'

test.describe('Authentication', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to the home page
    await page.goto('/')
  })

  test('should display login form', async ({ page }) => {
    // Navigate to login page
    await page.click('text=Sign In')
    
    // Check if login form is visible
    await expect(page.locator('form')).toBeVisible()
    await expect(page.locator('input[type="email"]')).toBeVisible()
    await expect(page.locator('input[type="password"]')).toBeVisible()
    await expect(page.locator('button[type="submit"]')).toBeVisible()
  })

  test('should show validation errors for empty form', async ({ page }) => {
    await page.click('text=Sign In')
    
    // Try to submit empty form
    await page.click('button[type="submit"]')
    
    // Check for validation errors
    await expect(page.locator('text=Email is required')).toBeVisible()
    await expect(page.locator('text=Password is required')).toBeVisible()
  })

  test('should show error for invalid email format', async ({ page }) => {
    await page.click('text=Sign In')
    
    // Fill invalid email
    await page.fill('input[type="email"]', 'invalid-email')
    await page.fill('input[type="password"]', 'password123')
    await page.click('button[type="submit"]')
    
    // Check for email validation error
    await expect(page.locator('text=Please enter a valid email address')).toBeVisible()
  })

  test('should show error for short password', async ({ page }) => {
    await page.click('text=Sign In')
    
    // Fill short password
    await page.fill('input[type="email"]', 'test@example.com')
    await page.fill('input[type="password"]', '123')
    await page.click('button[type="submit"]')
    
    // Check for password validation error
    await expect(page.locator('text=Password must be at least 6 characters')).toBeVisible()
  })

  test('should toggle password visibility', async ({ page }) => {
    await page.click('text=Sign In')
    
    const passwordInput = page.locator('input[type="password"]')
    const toggleButton = page.locator('[data-testid="toggle-password"]')
    
    // Initially password should be hidden
    await expect(passwordInput).toHaveAttribute('type', 'password')
    
    // Click toggle button
    await toggleButton.click()
    
    // Password should now be visible
    await expect(page.locator('input[type="text"]')).toBeVisible()
    
    // Click toggle button again
    await toggleButton.click()
    
    // Password should be hidden again
    await expect(passwordInput).toHaveAttribute('type', 'password')
  })

  test('should handle login with valid credentials', async ({ page }) => {
    await page.click('text=Sign In')
    
    // Fill valid credentials
    await page.fill('input[type="email"]', 'test@example.com')
    await page.fill('input[type="password"]', 'password123')
    
    // Mock successful login response
    await page.route('**/api/auth/signin', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: '1',
            email: 'test@example.com',
            name: 'Test User',
            role: 'CUSTOMER',
          },
        }),
      })
    })
    
    await page.click('button[type="submit"]')
    
    // Should redirect to dashboard or home page
    await expect(page).toHaveURL(/\/(dashboard|home)/)
  })

  test('should handle login with invalid credentials', async ({ page }) => {
    await page.click('text=Sign In')
    
    // Fill invalid credentials
    await page.fill('input[type="email"]', 'test@example.com')
    await page.fill('input[type="password"]', 'wrongpassword')
    
    // Mock failed login response
    await page.route('**/api/auth/signin', async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'Invalid credentials',
        }),
      })
    })
    
    await page.click('button[type="submit"]')
    
    // Should show error message
    await expect(page.locator('text=Invalid credentials')).toBeVisible()
  })

  test('should navigate to registration page', async ({ page }) => {
    await page.click('text=Sign In')
    
    // Click on "Don't have an account? Sign up" link
    await page.click('text=Sign up')
    
    // Should navigate to registration page
    await expect(page).toHaveURL(/\/register/)
    await expect(page.locator('text=Create Account')).toBeVisible()
  })

  test('should handle OAuth sign in', async ({ page }) => {
    await page.click('text=Sign In')
    
    // Mock OAuth providers
    await page.route('**/api/auth/providers', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          google: {
            id: 'google',
            name: 'Google',
            type: 'oauth',
            signinUrl: '/api/auth/signin/google',
          },
          github: {
            id: 'github',
            name: 'GitHub',
            type: 'oauth',
            signinUrl: '/api/auth/signin/github',
          },
        }),
      })
    })
    
    // Check if OAuth buttons are visible
    await expect(page.locator('text=Continue with Google')).toBeVisible()
    await expect(page.locator('text=Continue with GitHub')).toBeVisible()
    
    // Click Google OAuth button
    await page.click('text=Continue with Google')
    
    // Should redirect to OAuth provider (we'll mock this)
    await expect(page).toHaveURL(/google\.com\/oauth/)
  })

  test('should handle logout', async ({ page }) => {
    // Mock authenticated state
    await page.addInitScript(() => {
      window.localStorage.setItem('auth-token', 'mock-token')
    })
    
    await page.goto('/dashboard')
    
    // Click logout button
    await page.click('[data-testid="user-menu"]')
    await page.click('text=Sign Out')
    
    // Mock logout response
    await page.route('**/api/auth/signout', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      })
    })
    
    // Should redirect to home page
    await expect(page).toHaveURL('/')
    await expect(page.locator('text=Sign In')).toBeVisible()
  })

  test('should handle session expiration', async ({ page }) => {
    // Mock expired session
    await page.route('**/api/auth/session', async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Session expired' }),
      })
    })
    
    await page.goto('/dashboard')
    
    // Should redirect to login page
    await expect(page).toHaveURL(/\/login/)
    await expect(page.locator('text=Your session has expired')).toBeVisible()
  })

  test('should remember user preference for "Remember me"', async ({ page }) => {
    await page.click('text=Sign In')
    
    // Check "Remember me" checkbox
    await page.check('input[type="checkbox"]')
    
    // Fill credentials and submit
    await page.fill('input[type="email"]', 'test@example.com')
    await page.fill('input[type="password"]', 'password123')
    
    // Mock successful login with remember me
    await page.route('**/api/auth/signin', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: '1',
            email: 'test@example.com',
            name: 'Test User',
          },
          rememberMe: true,
        }),
      })
    })
    
    await page.click('button[type="submit"]')
    
    // Check if remember me preference is stored
    const rememberMe = await page.evaluate(() => localStorage.getItem('remember-me'))
    expect(rememberMe).toBe('true')
  })

  test('should handle password reset flow', async ({ page }) => {
    await page.click('text=Sign In')
    
    // Click "Forgot password?" link
    await page.click('text=Forgot password?')
    
    // Should navigate to password reset page
    await expect(page).toHaveURL(/\/forgot-password/)
    
    // Fill email and submit
    await page.fill('input[type="email"]', 'test@example.com')
    
    // Mock password reset request
    await page.route('**/api/auth/forgot-password', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          message: 'Password reset email sent',
        }),
      })
    })
    
    await page.click('button[type="submit"]')
    
    // Should show success message
    await expect(page.locator('text=Password reset email sent')).toBeVisible()
  })
})