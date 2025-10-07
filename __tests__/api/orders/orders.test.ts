import { createMocks } from 'node-mocks-http'
import handler from '@/app/api/orders/route'
import { prisma } from '@/lib/database'
import { getServerSession } from 'next-auth/next'

// Mock Prisma
jest.mock('@/lib/database', () => ({
  prisma: {
    order: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    orderItem: {
      createMany: jest.fn(),
    },
    product: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  },
}))

// Mock NextAuth
jest.mock('next-auth/next', () => ({
  getServerSession: jest.fn(),
}))

const mockPrisma = prisma as jest.Mocked<typeof prisma>
const mockGetServerSession = getServerSession as jest.MockedFunction<typeof getServerSession>

describe('/api/orders', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetServerSession.mockResolvedValue({
      user: { id: '1', email: 'test@example.com', role: 'ADMIN' },
      expires: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    })
  })

  describe('GET /api/orders', () => {
    it('should return orders with pagination', async () => {
      const mockOrders = [
        {
          id: '1',
          status: 'PENDING',
          total: 99.99,
          userId: '1',
          createdAt: new Date(),
          updatedAt: new Date(),
          orderItems: [
            {
              id: '1',
              productId: '1',
              quantity: 1,
              price: 99.99,
              product: {
                name: 'Test Product',
              },
            },
          ],
        },
      ]

      mockPrisma.order.findMany.mockResolvedValue(mockOrders)
      mockPrisma.order.count.mockResolvedValue(1)

      const { req, res } = createMocks({
        method: 'GET',
        query: { page: '1', limit: '10' },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      const data = JSON.parse(res._getData())
      expect(data.orders).toHaveLength(1)
      expect(data.total).toBe(1)
    })

    it('should filter orders by status', async () => {
      const mockOrders = [
        {
          id: '1',
          status: 'COMPLETED',
          total: 99.99,
          userId: '1',
          createdAt: new Date(),
          updatedAt: new Date(),
          orderItems: [],
        },
      ]

      mockPrisma.order.findMany.mockResolvedValue(mockOrders)
      mockPrisma.order.count.mockResolvedValue(1)

      const { req, res } = createMocks({
        method: 'GET',
        query: { status: 'COMPLETED' },
      })

      await handler(req, res)

      expect(mockPrisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: 'COMPLETED',
          }),
        })
      )
    })

    it('should require authentication', async () => {
      mockGetServerSession.mockResolvedValue(null)

      const { req, res } = createMocks({
        method: 'GET',
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(401)
    })
  })

  describe('POST /api/orders', () => {
    it('should create a new order with items', async () => {
      const mockProduct = {
        id: '1',
        name: 'Test Product',
        price: 99.99,
        inventory: 10,
      }

      const newOrder = {
        id: '2',
        status: 'PENDING',
        total: 99.99,
        userId: '1',
        createdAt: new Date(),
        updatedAt: new Date(),
      }

      mockPrisma.product.findUnique.mockResolvedValue(mockProduct)
      mockPrisma.order.create.mockResolvedValue(newOrder)
      mockPrisma.orderItem.createMany.mockResolvedValue({ count: 1 })

      const { req, res } = createMocks({
        method: 'POST',
        body: {
          items: [
            {
              productId: '1',
              quantity: 1,
            },
          ],
          shippingAddress: {
            street: '123 Test St',
            city: 'Test City',
            state: 'TS',
            zipCode: '12345',
            country: 'US',
          },
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(201)
      const data = JSON.parse(res._getData())
      expect(data.status).toBe('PENDING')
      expect(data.total).toBe(99.99)
    })

    it('should validate order items', async () => {
      const { req, res } = createMocks({
        method: 'POST',
        body: {
          items: [], // Invalid: empty items
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(400)
      const data = JSON.parse(res._getData())
      expect(data.error).toContain('items')
    })

    it('should check product availability', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(null)

      const { req, res } = createMocks({
        method: 'POST',
        body: {
          items: [
            {
              productId: 'nonexistent',
              quantity: 1,
            },
          ],
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(400)
      const data = JSON.parse(res._getData())
      expect(data.error).toContain('Product not found')
    })

    it('should check inventory levels', async () => {
      const mockProduct = {
        id: '1',
        name: 'Test Product',
        price: 99.99,
        inventory: 1,
      }

      mockPrisma.product.findUnique.mockResolvedValue(mockProduct)

      const { req, res } = createMocks({
        method: 'POST',
        body: {
          items: [
            {
              productId: '1',
              quantity: 5, // More than available inventory
            },
          ],
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(400)
      const data = JSON.parse(res._getData())
      expect(data.error).toContain('insufficient inventory')
    })
  })
})