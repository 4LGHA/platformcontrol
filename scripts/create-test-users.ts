import bcrypt from 'bcryptjs'
import { prisma } from '../lib/database'

async function createTestUsers() {
  console.log('Creating test users...')

  const testUsers = [
    {
      email: 'admin@platform.com',
      password: 'admin123',
      role: 'admin',
      name: 'Admin User'
    },
    {
      email: 'vendor@platform.com',
      password: 'vendor123',
      role: 'vendor',
      name: 'Vendor User'
    },
    {
      email: 'logistics@platform.com',
      password: 'logistics123',
      role: 'logistics',
      name: 'Logistics Partner'
    },
    {
      email: 'finance@platform.com',
      password: 'finance123',
      role: 'finance',
      name: 'Finance Team'
    }
  ]

  for (const userData of testUsers) {
    try {
      // Check if user already exists
      const existingUser = await prisma.user.findUnique({
        where: { email: userData.email }
      })

      if (existingUser) {
        console.log(`User ${userData.email} already exists, skipping...`)
        continue
      }

      // Hash password
      const hashedPassword = await bcrypt.hash(userData.password, 12)

      // Create user with profile
      const user = await prisma.user.create({
        data: {
          email: userData.email,
          password: hashedPassword,
          role: userData.role as any,
          emailVerified: new Date(), // Mark as verified for test users
          profile: {
            create: {
              firstName: userData.name.split(' ')[0],
              lastName: userData.name.split(' ').slice(1).join(' ') || '',
              notifications: JSON.stringify({
                email: true,
                push: true,
                marketing: false
              })
            }
          }
        },
        include: {
          profile: true
        }
      })

      console.log(`✅ Created user: ${user.email} (${user.role})`)
    } catch (error) {
      console.error(`❌ Failed to create user ${userData.email}:`, error)
    }
  }

  console.log('Test users creation completed!')
}

createTestUsers()
  .catch((error) => {
    console.error('Error creating test users:', error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })