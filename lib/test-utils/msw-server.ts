import { setupServer } from 'msw/node'
import { rest } from 'msw'

// Mock handlers for API endpoints
export const handlers = [
  // Auth endpoints
  rest.post('/api/auth/signin', (req, res, ctx) => {
    return res(
      ctx.status(200),
      ctx.json({
        user: {
          id: '1',
          email: 'test@example.com',
          name: 'Test User',
          role: 'ADMIN',
        },
      })
    )
  }),

  rest.post('/api/auth/signout', (req, res, ctx) => {
    return res(ctx.status(200), ctx.json({ success: true }))
  }),

  // Products endpoints
  rest.get('/api/products', (req, res, ctx) => {
    return res(
      ctx.status(200),
      ctx.json({
        products: [
          {
            id: '1',
            name: 'Test Product',
            price: 99.99,
            status: 'ACTIVE',
            createdAt: new Date().toISOString(),
          },
        ],
        total: 1,
        page: 1,
        limit: 10,
      })
    )
  }),

  rest.post('/api/products', (req, res, ctx) => {
    return res(
      ctx.status(201),
      ctx.json({
        id: '2',
        name: 'New Product',
        price: 149.99,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
      })
    )
  }),

  rest.get('/api/products/:id', (req, res, ctx) => {
    const { id } = req.params
    return res(
      ctx.status(200),
      ctx.json({
        id,
        name: 'Test Product',
        price: 99.99,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
      })
    )
  }),

  // Orders endpoints
  rest.get('/api/orders', (req, res, ctx) => {
    return res(
      ctx.status(200),
      ctx.json({
        orders: [
          {
            id: '1',
            status: 'PENDING',
            total: 99.99,
            createdAt: new Date().toISOString(),
          },
        ],
        total: 1,
        page: 1,
        limit: 10,
      })
    )
  }),

  rest.post('/api/orders', (req, res, ctx) => {
    return res(
      ctx.status(201),
      ctx.json({
        id: '2',
        status: 'PENDING',
        total: 149.99,
        createdAt: new Date().toISOString(),
      })
    )
  }),

  // Payments endpoints
  rest.post('/api/payments/create-intent', (req, res, ctx) => {
    return res(
      ctx.status(200),
      ctx.json({
        clientSecret: 'pi_test_client_secret',
        paymentIntentId: 'pi_test_123',
      })
    )
  }),

  // Users endpoints
  rest.get('/api/users', (req, res, ctx) => {
    return res(
      ctx.status(200),
      ctx.json({
        users: [
          {
            id: '1',
            email: 'test@example.com',
            name: 'Test User',
            role: 'ADMIN',
            createdAt: new Date().toISOString(),
          },
        ],
        total: 1,
        page: 1,
        limit: 10,
      })
    )
  }),

  // Analytics endpoints
  rest.get('/api/analytics/dashboard', (req, res, ctx) => {
    return res(
      ctx.status(200),
      ctx.json({
        totalRevenue: 10000,
        totalOrders: 100,
        totalUsers: 50,
        conversionRate: 2.5,
      })
    )
  }),

  // System endpoints
  rest.get('/api/system/health', (req, res, ctx) => {
    return res(
      ctx.status(200),
      ctx.json({
        status: 'healthy',
        database: 'connected',
        timestamp: new Date().toISOString(),
      })
    )
  }),
]

// Setup server with handlers
export const server = setupServer(...handlers)