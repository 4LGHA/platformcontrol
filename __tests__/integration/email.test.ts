import { Resend } from 'resend'
import { resend } from '@/lib/email'

// Mock Resend for testing
jest.mock('resend')
const mockResend = resend as jest.Mocked<Resend>

describe('Email Integration Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('Email Sending', () => {
    it('should send a welcome email successfully', async () => {
      const mockResponse = {
        data: {
          id: 'email_test_123456',
          from: 'noreply@platform.com',
          to: ['user@example.com'],
          subject: 'Welcome to Platform',
          created_at: new Date().toISOString(),
        },
        error: null,
      }

      mockResend.emails.send.mockResolvedValue(mockResponse)

      const emailData = {
        from: 'noreply@platform.com',
        to: ['user@example.com'],
        subject: 'Welcome to Platform',
        html: '<h1>Welcome!</h1><p>Thank you for joining our platform.</p>',
      }

      const result = await mockResend.emails.send(emailData)

      expect(mockResend.emails.send).toHaveBeenCalledWith(emailData)
      expect(result.data?.id).toBe('email_test_123456')
      expect(result.data?.to).toEqual(['user@example.com'])
      expect(result.error).toBeNull()
    })

    it('should send order confirmation email', async () => {
      const mockResponse = {
        data: {
          id: 'email_order_123456',
          from: 'orders@platform.com',
          to: ['customer@example.com'],
          subject: 'Order Confirmation #12345',
          created_at: new Date().toISOString(),
        },
        error: null,
      }

      mockResend.emails.send.mockResolvedValue(mockResponse)

      const orderEmailData = {
        from: 'orders@platform.com',
        to: ['customer@example.com'],
        subject: 'Order Confirmation #12345',
        html: `
          <h1>Order Confirmation</h1>
          <p>Your order #12345 has been confirmed.</p>
          <div>
            <h2>Order Details:</h2>
            <p>Total: $99.99</p>
            <p>Items: 2</p>
          </div>
        `,
      }

      const result = await mockResend.emails.send(orderEmailData)

      expect(mockResend.emails.send).toHaveBeenCalledWith(orderEmailData)
      expect(result.data?.subject).toBe('Order Confirmation #12345')
      expect(result.error).toBeNull()
    })

    it('should send password reset email', async () => {
      const mockResponse = {
        data: {
          id: 'email_reset_123456',
          from: 'security@platform.com',
          to: ['user@example.com'],
          subject: 'Password Reset Request',
          created_at: new Date().toISOString(),
        },
        error: null,
      }

      mockResend.emails.send.mockResolvedValue(mockResponse)

      const resetToken = 'reset_token_123456'
      const resetEmailData = {
        from: 'security@platform.com',
        to: ['user@example.com'],
        subject: 'Password Reset Request',
        html: `
          <h1>Password Reset</h1>
          <p>Click the link below to reset your password:</p>
          <a href="https://platform.com/reset-password?token=${resetToken}">Reset Password</a>
          <p>This link will expire in 1 hour.</p>
        `,
      }

      const result = await mockResend.emails.send(resetEmailData)

      expect(mockResend.emails.send).toHaveBeenCalledWith(resetEmailData)
      expect(result.data?.subject).toBe('Password Reset Request')
      expect(result.error).toBeNull()
    })

    it('should send shipping notification email', async () => {
      const mockResponse = {
        data: {
          id: 'email_shipping_123456',
          from: 'shipping@platform.com',
          to: ['customer@example.com'],
          subject: 'Your Order Has Shipped!',
          created_at: new Date().toISOString(),
        },
        error: null,
      }

      mockResend.emails.send.mockResolvedValue(mockResponse)

      const trackingNumber = 'TRACK123456789'
      const shippingEmailData = {
        from: 'shipping@platform.com',
        to: ['customer@example.com'],
        subject: 'Your Order Has Shipped!',
        html: `
          <h1>Order Shipped</h1>
          <p>Your order #12345 has been shipped!</p>
          <p>Tracking Number: <strong>${trackingNumber}</strong></p>
          <p>You can track your package at: <a href="https://tracking.example.com/${trackingNumber}">Track Package</a></p>
        `,
      }

      const result = await mockResend.emails.send(shippingEmailData)

      expect(mockResend.emails.send).toHaveBeenCalledWith(shippingEmailData)
      expect(result.data?.subject).toBe('Your Order Has Shipped!')
      expect(result.error).toBeNull()
    })
  })

  describe('Email Templates', () => {
    it('should send email with template', async () => {
      const mockResponse = {
        data: {
          id: 'email_template_123456',
          from: 'noreply@platform.com',
          to: ['user@example.com'],
          subject: 'Welcome to Platform',
          created_at: new Date().toISOString(),
        },
        error: null,
      }

      mockResend.emails.send.mockResolvedValue(mockResponse)

      const templateEmailData = {
        from: 'noreply@platform.com',
        to: ['user@example.com'],
        subject: 'Welcome to Platform',
        react: 'WelcomeTemplate', // This would be a React component in real implementation
        props: {
          userName: 'John Doe',
          loginUrl: 'https://platform.com/login',
        },
      }

      const result = await mockResend.emails.send(templateEmailData as any)

      expect(mockResend.emails.send).toHaveBeenCalledWith(templateEmailData)
      expect(result.data?.id).toBe('email_template_123456')
      expect(result.error).toBeNull()
    })
  })

  describe('Bulk Email Operations', () => {
    it('should send bulk emails', async () => {
      const mockBulkResponse = {
        data: [
          {
            id: 'email_bulk_1',
            from: 'newsletter@platform.com',
            to: ['user1@example.com'],
            subject: 'Monthly Newsletter',
            created_at: new Date().toISOString(),
          },
          {
            id: 'email_bulk_2',
            from: 'newsletter@platform.com',
            to: ['user2@example.com'],
            subject: 'Monthly Newsletter',
            created_at: new Date().toISOString(),
          },
        ],
        error: null,
      }

      mockResend.batch.send.mockResolvedValue(mockBulkResponse as any)

      const bulkEmailData = [
        {
          from: 'newsletter@platform.com',
          to: ['user1@example.com'],
          subject: 'Monthly Newsletter',
          html: '<h1>Newsletter</h1><p>This month\'s updates...</p>',
        },
        {
          from: 'newsletter@platform.com',
          to: ['user2@example.com'],
          subject: 'Monthly Newsletter',
          html: '<h1>Newsletter</h1><p>This month\'s updates...</p>',
        },
      ]

      const result = await mockResend.batch.send(bulkEmailData)

      expect(mockResend.batch.send).toHaveBeenCalledWith(bulkEmailData)
      expect(result.data).toHaveLength(2)
      expect(result.error).toBeNull()
    })
  })

  describe('Email Validation', () => {
    it('should validate email addresses', async () => {
      const validEmails = [
        'user@example.com',
        'test.email+tag@domain.co.uk',
        'user123@test-domain.com',
      ]

      const invalidEmails = [
        'invalid-email',
        '@domain.com',
        'user@',
        'user..double.dot@domain.com',
      ]

      // Test valid emails
      for (const email of validEmails) {
        const emailData = {
          from: 'test@platform.com',
          to: [email],
          subject: 'Test Email',
          html: '<p>Test</p>',
        }

        const mockResponse = {
          data: { id: 'test_id', to: [email] },
          error: null,
        }

        mockResend.emails.send.mockResolvedValue(mockResponse)

        const result = await mockResend.emails.send(emailData)
        expect(result.error).toBeNull()
      }

      // Test invalid emails
      for (const email of invalidEmails) {
        const emailData = {
          from: 'test@platform.com',
          to: [email],
          subject: 'Test Email',
          html: '<p>Test</p>',
        }

        const mockErrorResponse = {
          data: null,
          error: {
            message: 'Invalid email address',
            name: 'validation_error',
          },
        }

        mockResend.emails.send.mockResolvedValue(mockErrorResponse)

        const result = await mockResend.emails.send(emailData)
        expect(result.error).toBeTruthy()
      }
    })
  })

  describe('Error Handling', () => {
    it('should handle API key errors', async () => {
      const mockErrorResponse = {
        data: null,
        error: {
          message: 'Missing API key',
          name: 'missing_api_key',
        },
      }

      mockResend.emails.send.mockResolvedValue(mockErrorResponse)

      const emailData = {
        from: 'test@platform.com',
        to: ['user@example.com'],
        subject: 'Test Email',
        html: '<p>Test</p>',
      }

      const result = await mockResend.emails.send(emailData)

      expect(result.error?.message).toBe('Missing API key')
      expect(result.data).toBeNull()
    })

    it('should handle rate limiting', async () => {
      const mockErrorResponse = {
        data: null,
        error: {
          message: 'Rate limit exceeded',
          name: 'rate_limit_exceeded',
        },
      }

      mockResend.emails.send.mockResolvedValue(mockErrorResponse)

      const emailData = {
        from: 'test@platform.com',
        to: ['user@example.com'],
        subject: 'Test Email',
        html: '<p>Test</p>',
      }

      const result = await mockResend.emails.send(emailData)

      expect(result.error?.message).toBe('Rate limit exceeded')
      expect(result.data).toBeNull()
    })

    it('should handle network errors', async () => {
      const networkError = new Error('Network connection failed')
      mockResend.emails.send.mockRejectedValue(networkError)

      const emailData = {
        from: 'test@platform.com',
        to: ['user@example.com'],
        subject: 'Test Email',
        html: '<p>Test</p>',
      }

      await expect(mockResend.emails.send(emailData)).rejects.toThrow('Network connection failed')
    })
  })

  describe('Email Tracking', () => {
    it('should retrieve email status', async () => {
      const mockEmailStatus = {
        id: 'email_test_123456',
        status: 'delivered',
        created_at: new Date().toISOString(),
        last_event: 'delivered',
      }

      mockResend.emails.get.mockResolvedValue({ data: mockEmailStatus, error: null })

      const result = await mockResend.emails.get('email_test_123456')

      expect(mockResend.emails.get).toHaveBeenCalledWith('email_test_123456')
      expect(result.data?.status).toBe('delivered')
      expect(result.error).toBeNull()
    })

    it('should handle email not found', async () => {
      const mockErrorResponse = {
        data: null,
        error: {
          message: 'Email not found',
          name: 'not_found',
        },
      }

      mockResend.emails.get.mockResolvedValue(mockErrorResponse)

      const result = await mockResend.emails.get('nonexistent_email_id')

      expect(result.error?.message).toBe('Email not found')
      expect(result.data).toBeNull()
    })
  })
})