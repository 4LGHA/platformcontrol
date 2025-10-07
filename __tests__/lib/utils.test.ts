import { cn, formatCurrency, formatDate, validateEmail, generateId } from '@/lib/utils'

describe('Utils', () => {
  describe('cn (className utility)', () => {
    it('should merge class names correctly', () => {
      expect(cn('class1', 'class2')).toBe('class1 class2')
    })

    it('should handle conditional classes', () => {
      expect(cn('base', true && 'conditional', false && 'hidden')).toBe('base conditional')
    })

    it('should handle undefined and null values', () => {
      expect(cn('base', undefined, null, 'end')).toBe('base end')
    })

    it('should handle Tailwind class conflicts', () => {
      expect(cn('px-2 px-4')).toBe('px-4')
      expect(cn('text-red-500 text-blue-500')).toBe('text-blue-500')
    })
  })

  describe('formatCurrency', () => {
    it('should format currency with default USD', () => {
      expect(formatCurrency(99.99)).toBe('$99.99')
      expect(formatCurrency(1000)).toBe('$1,000.00')
    })

    it('should format currency with different currencies', () => {
      expect(formatCurrency(99.99, 'EUR')).toBe('€99.99')
      expect(formatCurrency(99.99, 'GBP')).toBe('£99.99')
    })

    it('should handle zero and negative values', () => {
      expect(formatCurrency(0)).toBe('$0.00')
      expect(formatCurrency(-50.25)).toBe('-$50.25')
    })

    it('should handle large numbers', () => {
      expect(formatCurrency(1234567.89)).toBe('$1,234,567.89')
    })
  })

  describe('formatDate', () => {
    const testDate = new Date('2024-01-15T10:30:00Z')

    it('should format date with default format', () => {
      const formatted = formatDate(testDate)
      expect(formatted).toMatch(/Jan 15, 2024/)
    })

    it('should format date with custom format', () => {
      const formatted = formatDate(testDate, 'yyyy-MM-dd')
      expect(formatted).toBe('2024-01-15')
    })

    it('should handle string dates', () => {
      const formatted = formatDate('2024-01-15')
      expect(formatted).toMatch(/Jan 15, 2024/)
    })

    it('should handle invalid dates', () => {
      expect(() => formatDate('invalid-date')).toThrow()
    })
  })

  describe('validateEmail', () => {
    it('should validate correct email addresses', () => {
      expect(validateEmail('test@example.com')).toBe(true)
      expect(validateEmail('user.name+tag@domain.co.uk')).toBe(true)
      expect(validateEmail('user123@test-domain.org')).toBe(true)
    })

    it('should reject invalid email addresses', () => {
      expect(validateEmail('invalid-email')).toBe(false)
      expect(validateEmail('test@')).toBe(false)
      expect(validateEmail('@domain.com')).toBe(false)
      expect(validateEmail('test..test@domain.com')).toBe(false)
      expect(validateEmail('')).toBe(false)
    })

    it('should handle edge cases', () => {
      expect(validateEmail('a@b.co')).toBe(true)
      expect(validateEmail('test@domain')).toBe(false)
      expect(validateEmail('test@domain.')).toBe(false)
    })
  })

  describe('generateId', () => {
    it('should generate unique IDs', () => {
      const id1 = generateId()
      const id2 = generateId()
      
      expect(id1).not.toBe(id2)
      expect(typeof id1).toBe('string')
      expect(typeof id2).toBe('string')
    })

    it('should generate IDs of consistent length', () => {
      const id1 = generateId()
      const id2 = generateId()
      
      expect(id1.length).toBe(id2.length)
      expect(id1.length).toBeGreaterThan(10)
    })

    it('should generate IDs with custom prefix', () => {
      const id = generateId('user_')
      expect(id).toMatch(/^user_/)
    })

    it('should generate IDs with custom length', () => {
      const id = generateId('', 20)
      expect(id.length).toBe(20)
    })
  })
})