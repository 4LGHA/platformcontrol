import { createMocks } from 'node-mocks-http'
import handler from '@/app/api/products/route'
import { prisma } from '@/lib/database'

// Mock Prisma
jest.mock('@/lib/database', () => ({
  prisma: {
    product: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
  },
}))

// Mock NextAuth
jest.mock('next-auth/next', () => ({
  getServerSession: jest.fn(),
}))

const mockPrisma = prisma as jest.Mocked<typeof prisma>

describe('/api/products', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('GET /api/products', () => {
    it('should return products with pagination', async () => {
      const mockProducts = [
        {
          id: '1',
          name: 'Test Product 1',
          description: 'Test description 1',
          price: 99.99,
          status: 'ACTIVE',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: '2',
          name: 'Test Product 2',
          description: 'Test description 2',
          price: 149.99,
          status: 'ACTIVE',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]

      mockPrisma.product.findMany.mockResolvedValue(mockProducts)
      mockPrisma.product.count.mockResolvedValue(2)

      const { req, res } = createMocks({
        method: 'GET',
        query: { page: '1', limit: '10' },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      const data = JSON.parse(res._getData())
      expect(data.products).toHaveLength(2)
      expect(data.total).toBe(2)
      expect(data.page).toBe(1)
      expect(data.limit).toBe(10)
    })

    it('should handle search query', async () => {
      const mockProducts = [
        {
          id: '1',
          name: 'Searched Product',
          description: 'Test description',
          price: 99.99,
          status: 'ACTIVE',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]

      mockPrisma.product.findMany.mockResolvedValue(mockProducts)
      mockPrisma.product.count.mockResolvedValue(1)

      const { req, res } = createMocks({
        method: 'GET',
        query: { search: 'Searched', page: '1', limit: '10' },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              expect.objectContaining({
                name: expect.objectContaining({
                  contains: 'Searched',
                }),
              }),
            ]),
          }),
        })
      )
    })

    it('should handle database errors', async () => {
      mockPrisma.product.findMany.mockRejectedValue(new Error('Database error'))

      const { req, res } = createMocks({
        method: 'GET',
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(500)
      const data = JSON.parse(res._getData())
      expect(data.error).toBe('Internal server error')
    })
  })

  describe('POST /api/products', () => {
    it('should create a new product', async () => {
      const newProduct = {
        id: '3',
        name: 'New Product',
        description: 'New product description',
        price: 199.99,
        status: 'ACTIVE',
        createdAt: new Date(),
        updatedAt: new Date(),
      }

      mockPrisma.product.create.mockResolvedValue(newProduct)

      const { req, res } = createMocks({
        method: 'POST',
        body: {
          name: 'New Product',
          description: 'New product description',
          price: 199.99,
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(201)
      const data = JSON.parse(res._getData())
      expect(data.name).toBe('New Product')
      expect(data.price).toBe(199.99)
    })

    it('should validate required fields', async () => {
      const { req, res } = createMocks({
        method: 'POST',
        body: {
          name: '', // Invalid: empty name
          price: 'invalid', // Invalid: non-numeric price
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(400)
      const data = JSON.parse(res._getData())
      expect(data.error).toContain('validation')
    })

    it('should handle duplicate product names', async () => {
      mockPrisma.product.create.mockRejectedValue(
        new Error('Unique constraint failed')
      )

      const { req, res } = createMocks({
        method: 'POST',
        body: {
          name: 'Duplicate Product',
          description: 'Test description',
          price: 99.99,
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(409)
      const data = JSON.parse(res._getData())
      expect(data.error).toContain('already exists')
    })
  })
})