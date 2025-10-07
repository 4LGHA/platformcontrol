import { prisma } from '@/lib/database'
import { PrismaClient } from '@prisma/client'

// Use a separate test database
const testPrisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.TEST_DATABASE_URL || 'postgresql://test:test@localhost:5432/test_db',
    },
  },
})

describe('Database Integration Tests', () => {
  beforeAll(async () => {
    // Clean up test database before running tests
    await testPrisma.$executeRaw`TRUNCATE TABLE "User", "Product", "Order", "OrderItem", "Payment" CASCADE`
  })

  afterAll(async () => {
    // Clean up after tests
    await testPrisma.$executeRaw`TRUNCATE TABLE "User", "Product", "Order", "OrderItem", "Payment" CASCADE`
    await testPrisma.$disconnect()
  })

  describe('User Operations', () => {
    it('should create and retrieve a user', async () => {
      const userData = {
        email: 'test@example.com',
        name: 'Test User',
        role: 'CUSTOMER' as const,
      }

      const createdUser = await testPrisma.user.create({
        data: userData,
      })

      expect(createdUser.email).toBe(userData.email)
      expect(createdUser.name).toBe(userData.name)
      expect(createdUser.role).toBe(userData.role)
      expect(createdUser.id).toBeDefined()

      const retrievedUser = await testPrisma.user.findUnique({
        where: { id: createdUser.id },
      })

      expect(retrievedUser).toEqual(createdUser)
    })

    it('should enforce unique email constraint', async () => {
      const userData = {
        email: 'duplicate@example.com',
        name: 'User 1',
        role: 'CUSTOMER' as const,
      }

      await testPrisma.user.create({ data: userData })

      await expect(
        testPrisma.user.create({
          data: { ...userData, name: 'User 2' },
        })
      ).rejects.toThrow()
    })
  })

  describe('Product Operations', () => {
    it('should create and manage product inventory', async () => {
      const productData = {
        name: 'Test Product',
        description: 'A test product',
        price: 99.99,
        inventory: 10,
        status: 'ACTIVE' as const,
      }

      const createdProduct = await testPrisma.product.create({
        data: productData,
      })

      expect(createdProduct.name).toBe(productData.name)
      expect(createdProduct.price).toBe(productData.price)
      expect(createdProduct.inventory).toBe(productData.inventory)

      // Update inventory
      const updatedProduct = await testPrisma.product.update({
        where: { id: createdProduct.id },
        data: { inventory: 5 },
      })

      expect(updatedProduct.inventory).toBe(5)
    })

    it('should handle product search and filtering', async () => {
      await testPrisma.product.createMany({
        data: [
          {
            name: 'Laptop Computer',
            description: 'High-performance laptop',
            price: 999.99,
            inventory: 5,
            status: 'ACTIVE',
          },
          {
            name: 'Wireless Mouse',
            description: 'Ergonomic wireless mouse',
            price: 29.99,
            inventory: 20,
            status: 'ACTIVE',
          },
          {
            name: 'Keyboard',
            description: 'Mechanical keyboard',
            price: 79.99,
            inventory: 0,
            status: 'OUT_OF_STOCK',
          },
        ],
      })

      // Search by name
      const laptops = await testPrisma.product.findMany({
        where: {
          name: {
            contains: 'Laptop',
            mode: 'insensitive',
          },
        },
      })

      expect(laptops).toHaveLength(1)
      expect(laptops[0].name).toBe('Laptop Computer')

      // Filter by status
      const activeProducts = await testPrisma.product.findMany({
        where: { status: 'ACTIVE' },
      })

      expect(activeProducts.length).toBeGreaterThanOrEqual(2)

      // Filter by price range
      const affordableProducts = await testPrisma.product.findMany({
        where: {
          price: {
            lte: 50,
          },
        },
      })

      expect(affordableProducts.length).toBeGreaterThanOrEqual(1)
    })
  })

  describe('Order Operations', () => {
    let testUser: any
    let testProduct: any

    beforeEach(async () => {
      testUser = await testPrisma.user.create({
        data: {
          email: `order-test-${Date.now()}@example.com`,
          name: 'Order Test User',
          role: 'CUSTOMER',
        },
      })

      testProduct = await testPrisma.product.create({
        data: {
          name: `Test Product ${Date.now()}`,
          description: 'Product for order testing',
          price: 49.99,
          inventory: 10,
          status: 'ACTIVE',
        },
      })
    })

    it('should create order with items and update inventory', async () => {
      const orderData = {
        userId: testUser.id,
        status: 'PENDING' as const,
        total: 99.98,
        shippingAddress: {
          street: '123 Test St',
          city: 'Test City',
          state: 'TS',
          zipCode: '12345',
          country: 'US',
        },
      }

      const createdOrder = await testPrisma.order.create({
        data: orderData,
      })

      // Create order items
      await testPrisma.orderItem.create({
        data: {
          orderId: createdOrder.id,
          productId: testProduct.id,
          quantity: 2,
          price: testProduct.price,
        },
      })

      // Update product inventory
      await testPrisma.product.update({
        where: { id: testProduct.id },
        data: {
          inventory: {
            decrement: 2,
          },
        },
      })

      // Verify order creation
      const orderWithItems = await testPrisma.order.findUnique({
        where: { id: createdOrder.id },
        include: {
          orderItems: {
            include: {
              product: true,
            },
          },
        },
      })

      expect(orderWithItems?.orderItems).toHaveLength(1)
      expect(orderWithItems?.orderItems[0].quantity).toBe(2)
      expect(orderWithItems?.orderItems[0].product.name).toBe(testProduct.name)

      // Verify inventory update
      const updatedProduct = await testPrisma.product.findUnique({
        where: { id: testProduct.id },
      })

      expect(updatedProduct?.inventory).toBe(8)
    })

    it('should handle order status transitions', async () => {
      const order = await testPrisma.order.create({
        data: {
          userId: testUser.id,
          status: 'PENDING',
          total: 49.99,
        },
      })

      // Update to processing
      const processingOrder = await testPrisma.order.update({
        where: { id: order.id },
        data: { status: 'PROCESSING' },
      })

      expect(processingOrder.status).toBe('PROCESSING')

      // Update to shipped
      const shippedOrder = await testPrisma.order.update({
        where: { id: order.id },
        data: { 
          status: 'SHIPPED',
          trackingNumber: 'TRACK123456',
        },
      })

      expect(shippedOrder.status).toBe('SHIPPED')
      expect(shippedOrder.trackingNumber).toBe('TRACK123456')
    })
  })

  describe('Payment Operations', () => {
    let testOrder: any

    beforeEach(async () => {
      const testUser = await testPrisma.user.create({
        data: {
          email: `payment-test-${Date.now()}@example.com`,
          name: 'Payment Test User',
          role: 'CUSTOMER',
        },
      })

      testOrder = await testPrisma.order.create({
        data: {
          userId: testUser.id,
          status: 'PENDING',
          total: 99.99,
        },
      })
    })

    it('should create and update payment records', async () => {
      const paymentData = {
        orderId: testOrder.id,
        stripePaymentIntentId: 'pi_test_123456',
        amount: testOrder.total,
        status: 'PENDING' as const,
      }

      const createdPayment = await testPrisma.payment.create({
        data: paymentData,
      })

      expect(createdPayment.orderId).toBe(testOrder.id)
      expect(createdPayment.amount).toBe(testOrder.total)
      expect(createdPayment.status).toBe('PENDING')

      // Update payment to completed
      const completedPayment = await testPrisma.payment.update({
        where: { id: createdPayment.id },
        data: { 
          status: 'COMPLETED',
          paidAt: new Date(),
        },
      })

      expect(completedPayment.status).toBe('COMPLETED')
      expect(completedPayment.paidAt).toBeDefined()

      // Update order status
      await testPrisma.order.update({
        where: { id: testOrder.id },
        data: { status: 'PAID' },
      })

      const updatedOrder = await testPrisma.order.findUnique({
        where: { id: testOrder.id },
      })

      expect(updatedOrder?.status).toBe('PAID')
    })
  })

  describe('Complex Queries', () => {
    it('should perform complex aggregations and joins', async () => {
      // Create test data
      const user = await testPrisma.user.create({
        data: {
          email: `complex-test-${Date.now()}@example.com`,
          name: 'Complex Test User',
          role: 'CUSTOMER',
        },
      })

      const products = await testPrisma.product.createMany({
        data: [
          { name: 'Product A', price: 10.00, inventory: 100, status: 'ACTIVE' },
          { name: 'Product B', price: 20.00, inventory: 50, status: 'ACTIVE' },
        ],
      })

      const createdProducts = await testPrisma.product.findMany({
        where: { name: { in: ['Product A', 'Product B'] } },
      })

      // Create orders
      const order1 = await testPrisma.order.create({
        data: {
          userId: user.id,
          status: 'COMPLETED',
          total: 30.00,
        },
      })

      const order2 = await testPrisma.order.create({
        data: {
          userId: user.id,
          status: 'COMPLETED',
          total: 40.00,
        },
      })

      // Create order items
      await testPrisma.orderItem.createMany({
        data: [
          { orderId: order1.id, productId: createdProducts[0].id, quantity: 1, price: 10.00 },
          { orderId: order1.id, productId: createdProducts[1].id, quantity: 1, price: 20.00 },
          { orderId: order2.id, productId: createdProducts[1].id, quantity: 2, price: 20.00 },
        ],
      })

      // Complex query: User with orders and order items
      const userWithOrders = await testPrisma.user.findUnique({
        where: { id: user.id },
        include: {
          orders: {
            include: {
              orderItems: {
                include: {
                  product: true,
                },
              },
            },
          },
        },
      })

      expect(userWithOrders?.orders).toHaveLength(2)
      expect(userWithOrders?.orders[0].orderItems).toHaveLength(2)
      expect(userWithOrders?.orders[1].orderItems).toHaveLength(1)

      // Aggregation query: Total revenue
      const totalRevenue = await testPrisma.order.aggregate({
        where: { status: 'COMPLETED' },
        _sum: { total: true },
        _count: true,
      })

      expect(totalRevenue._sum.total).toBeGreaterThan(0)
      expect(totalRevenue._count).toBeGreaterThan(0)
    })
  })
})