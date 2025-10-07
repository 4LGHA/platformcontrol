import { createMocks } from 'node-mocks-http'
import handler from '@/app/api/payments/create-intent/route'
import { stripe } from '@/lib/stripe-real'
import { prisma } from '@/lib/database'

// Mock Stripe
jest.mock('@/lib/stripe-real', () => ({
  stripe: {
    paymentIntents: {
      create: jest.fn(),
      retrieve: jest.fn(),
      update: jest.fn(),
    },
  },
}))

// Mock Prisma
jest.mock('@/lib/database', () => ({
  prisma: {
    payment: {
      create: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn(),
    },
    order: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  },
}))

// Mock NextAuth
jest.mock('next-auth/next', () => ({
  getServerSession: jest.fn().mockResolvedValue({
    user: { id: '1', email: 'test@example.com' },
  }),
}))

const mockStripe = stripe as jest.Mocked<typeof stripe>
const mockPrisma = prisma as jest.Mocked<typeof prisma>

describe('/api/payments', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('POST /api/payments/create-intent', () => {
    it('should create a payment intent successfully', async () => {
      const mockOrder = {
        id: '1',
        total: 99.99,
        status: 'PENDING',
        userId: '1',
      }

      const mockPaymentIntent = {
        id: 'pi_test_123',
        client_secret: 'pi_test_123_secret',
        amount: 9999,
        currency: 'usd',
        status: 'requires_payment_method',
      }

      const mockPayment = {
        id: '1',
        orderId: '1',
        stripePaymentIntentId: 'pi_test_123',
        amount: 99.99,
        status: 'PENDING',
      }

      mockPrisma.order.findUnique.mockResolvedValue(mockOrder)
      mockStripe.paymentIntents.create.mockResolvedValue(mockPaymentIntent as any)
      mockPrisma.payment.create.mockResolvedValue(mockPayment)

      const { req, res } = createMocks({
        method: 'POST',
        body: {
          orderId: '1',
          amount: 99.99,
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      const data = JSON.parse(res._getData())
      expect(data.clientSecret).toBe('pi_test_123_secret')
      expect(data.paymentIntentId).toBe('pi_test_123')
    })

    it('should validate order exists', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(null)

      const { req, res } = createMocks({
        method: 'POST',
        body: {
          orderId: 'nonexistent',
          amount: 99.99,
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(404)
      const data = JSON.parse(res._getData())
      expect(data.error).toContain('Order not found')
    })

    it('should validate amount matches order total', async () => {
      const mockOrder = {
        id: '1',
        total: 99.99,
        status: 'PENDING',
        userId: '1',
      }

      mockPrisma.order.findUnique.mockResolvedValue(mockOrder)

      const { req, res } = createMocks({
        method: 'POST',
        body: {
          orderId: '1',
          amount: 149.99, // Different from order total
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(400)
      const data = JSON.parse(res._getData())
      expect(data.error).toContain('Amount mismatch')
    })

    it('should handle Stripe errors', async () => {
      const mockOrder = {
        id: '1',
        total: 99.99,
        status: 'PENDING',
        userId: '1',
      }

      mockPrisma.order.findUnique.mockResolvedValue(mockOrder)
      mockStripe.paymentIntents.create.mockRejectedValue(
        new Error('Stripe API error')
      )

      const { req, res } = createMocks({
        method: 'POST',
        body: {
          orderId: '1',
          amount: 99.99,
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(500)
      const data = JSON.parse(res._getData())
      expect(data.error).toContain('Payment processing failed')
    })

    it('should validate required fields', async () => {
      const { req, res } = createMocks({
        method: 'POST',
        body: {
          // Missing orderId and amount
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(400)
      const data = JSON.parse(res._getData())
      expect(data.error).toContain('required')
    })

    it('should prevent duplicate payment intents', async () => {
      const mockOrder = {
        id: '1',
        total: 99.99,
        status: 'PENDING',
        userId: '1',
      }

      const existingPayment = {
        id: '1',
        orderId: '1',
        stripePaymentIntentId: 'pi_existing_123',
        status: 'PENDING',
      }

      mockPrisma.order.findUnique.mockResolvedValue(mockOrder)
      mockPrisma.payment.findUnique.mockResolvedValue(existingPayment)

      const { req, res } = createMocks({
        method: 'POST',
        body: {
          orderId: '1',
          amount: 99.99,
        },
      })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(409)
      const data = JSON.parse(res._getData())
      expect(data.error).toContain('Payment already exists')
    })
  })
})