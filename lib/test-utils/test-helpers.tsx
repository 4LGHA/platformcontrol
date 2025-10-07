import React, { ReactElement } from 'react'
import { render, RenderOptions } from '@testing-library/react'
import { SessionProvider } from 'next-auth/react'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/toaster'

// Mock session for testing
const mockSession = {
  user: {
    id: '1',
    email: 'test@example.com',
    name: 'Test User',
    role: 'ADMIN',
  },
  expires: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
}

// Custom render function with providers
const AllTheProviders = ({ children }: { children: React.ReactNode }) => {
  return (
    <SessionProvider session={mockSession}>
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
        disableTransitionOnChange
      >
        {children}
        <Toaster />
      </ThemeProvider>
    </SessionProvider>
  )
}

const customRender = (
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>
) => render(ui, { wrapper: AllTheProviders, ...options })

// Re-export everything
export * from '@testing-library/react'
export { customRender as render }

// Custom matchers and utilities
export const mockUser = {
  id: '1',
  email: 'test@example.com',
  name: 'Test User',
  role: 'ADMIN' as const,
}

export const mockProduct = {
  id: '1',
  name: 'Test Product',
  description: 'Test product description',
  price: 99.99,
  status: 'ACTIVE' as const,
  createdAt: new Date(),
  updatedAt: new Date(),
}

export const mockOrder = {
  id: '1',
  status: 'PENDING' as const,
  total: 99.99,
  userId: '1',
  createdAt: new Date(),
  updatedAt: new Date(),
}

// Mock API responses
export const createMockApiResponse = <T>(data: T, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => data,
  text: async () => JSON.stringify(data),
})

// Wait for async operations
export const waitForLoadingToFinish = () =>
  new Promise((resolve) => setTimeout(resolve, 0))

// Mock fetch with custom response
export const mockFetch = (response: any, status = 200) => {
  global.fetch = jest.fn().mockResolvedValue(
    createMockApiResponse(response, status)
  )
}

// Reset all mocks
export const resetMocks = () => {
  jest.clearAllMocks()
  if (global.fetch && typeof global.fetch === 'function') {
    ;(global.fetch as jest.Mock).mockClear()
  }
}