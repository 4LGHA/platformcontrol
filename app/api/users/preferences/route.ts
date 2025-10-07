import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { z } from 'zod'

const preferencesSchema = z.object({
  notifications: z.object({
    email: z.object({
      orderUpdates: z.boolean().default(true),
      promotions: z.boolean().default(false),
      newsletter: z.boolean().default(false),
      productUpdates: z.boolean().default(true),
      securityAlerts: z.boolean().default(true),
    }).optional(),
    push: z.object({
      orderUpdates: z.boolean().default(true),
      promotions: z.boolean().default(false),
      messages: z.boolean().default(true),
      reminders: z.boolean().default(true),
    }).optional(),
    sms: z.object({
      orderUpdates: z.boolean().default(false),
      securityAlerts: z.boolean().default(true),
    }).optional(),
  }).optional(),
  privacy: z.object({
    profileVisibility: z.enum(['PUBLIC', 'PRIVATE', 'FRIENDS_ONLY']).default('PUBLIC'),
    showOnlineStatus: z.boolean().default(true),
    allowMessages: z.boolean().default(true),
    dataCollection: z.boolean().default(true),
    analyticsTracking: z.boolean().default(true),
  }).optional(),
  display: z.object({
    theme: z.enum(['LIGHT', 'DARK', 'AUTO']).default('AUTO'),
    language: z.string().default('en'),
    currency: z.string().default('USD'),
    timezone: z.string().default('UTC'),
    dateFormat: z.enum(['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD']).default('MM/DD/YYYY'),
    itemsPerPage: z.number().min(10).max(100).default(20),
  }).optional(),
  shopping: z.object({
    defaultPaymentMethod: z.string().optional(),
    defaultShippingAddress: z.string().optional(),
    savePaymentMethods: z.boolean().default(true),
    autoApplyCoupons: z.boolean().default(true),
    wishlistVisibility: z.enum(['PUBLIC', 'PRIVATE', 'FRIENDS_ONLY']).default('PRIVATE'),
  }).optional(),
  vendor: z.object({
    autoAcceptOrders: z.boolean().default(false),
    lowStockThreshold: z.number().min(0).default(10),
    vacationMode: z.boolean().default(false),
    vacationMessage: z.string().optional(),
    processingTime: z.number().min(1).max(30).default(3), // days
  }).optional(),
})

// GET /api/users/preferences - Get user preferences
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const userPreferences = await prisma.userPreferences.findUnique({
      where: { userId: session.user.id },
    })

    // Return default preferences if none exist
    if (!userPreferences) {
      const defaultPreferences = {
        notifications: {
          email: {
            orderUpdates: true,
            promotions: false,
            newsletter: false,
            productUpdates: true,
            securityAlerts: true,
          },
          push: {
            orderUpdates: true,
            promotions: false,
            messages: true,
            reminders: true,
          },
          sms: {
            orderUpdates: false,
            securityAlerts: true,
          },
        },
        privacy: {
          profileVisibility: 'PUBLIC',
          showOnlineStatus: true,
          allowMessages: true,
          dataCollection: true,
          analyticsTracking: true,
        },
        display: {
          theme: 'AUTO',
          language: 'en',
          currency: 'USD',
          timezone: 'UTC',
          dateFormat: 'MM/DD/YYYY',
          itemsPerPage: 20,
        },
        shopping: {
          savePaymentMethods: true,
          autoApplyCoupons: true,
          wishlistVisibility: 'PRIVATE',
        },
        vendor: session.user.role === 'VENDOR' ? {
          autoAcceptOrders: false,
          lowStockThreshold: 10,
          vacationMode: false,
          processingTime: 3,
        } : undefined,
      }

      return NextResponse.json({
        success: true,
        data: defaultPreferences,
      })
    }

    return NextResponse.json({
      success: true,
      data: userPreferences.preferences,
    })
  } catch (error) {
    console.error('Error fetching user preferences:', error)
    return NextResponse.json(
      { error: 'Failed to fetch preferences' },
      { status: 500 }
    )
  }
}

// PUT /api/users/preferences - Update user preferences
export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const body = await request.json()
    const validatedData = preferencesSchema.parse(body)

    // Get existing preferences
    const existingPreferences = await prisma.userPreferences.findUnique({
      where: { userId: session.user.id },
    })

    let updatedPreferences: any = {}

    if (existingPreferences) {
      // Merge with existing preferences
      updatedPreferences = {
        ...existingPreferences.preferences,
        ...validatedData,
      }

      // Deep merge nested objects
      if (validatedData.notifications) {
        updatedPreferences.notifications = {
          ...existingPreferences.preferences?.notifications,
          ...validatedData.notifications,
        }
        
        if (validatedData.notifications.email) {
          updatedPreferences.notifications.email = {
            ...existingPreferences.preferences?.notifications?.email,
            ...validatedData.notifications.email,
          }
        }
        
        if (validatedData.notifications.push) {
          updatedPreferences.notifications.push = {
            ...existingPreferences.preferences?.notifications?.push,
            ...validatedData.notifications.push,
          }
        }
        
        if (validatedData.notifications.sms) {
          updatedPreferences.notifications.sms = {
            ...existingPreferences.preferences?.notifications?.sms,
            ...validatedData.notifications.sms,
          }
        }
      }

      if (validatedData.privacy) {
        updatedPreferences.privacy = {
          ...existingPreferences.preferences?.privacy,
          ...validatedData.privacy,
        }
      }

      if (validatedData.display) {
        updatedPreferences.display = {
          ...existingPreferences.preferences?.display,
          ...validatedData.display,
        }
      }

      if (validatedData.shopping) {
        updatedPreferences.shopping = {
          ...existingPreferences.preferences?.shopping,
          ...validatedData.shopping,
        }
      }

      if (validatedData.vendor && session.user.role === 'VENDOR') {
        updatedPreferences.vendor = {
          ...existingPreferences.preferences?.vendor,
          ...validatedData.vendor,
        }
      }
    } else {
      updatedPreferences = validatedData
    }

    // Update or create preferences
    const preferences = await prisma.userPreferences.upsert({
      where: { userId: session.user.id },
      update: {
        preferences: updatedPreferences,
        updatedAt: new Date(),
      },
      create: {
        userId: session.user.id,
        preferences: updatedPreferences,
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Preferences updated successfully',
      data: preferences.preferences,
    })
  } catch (error) {
    console.error('Error updating user preferences:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid preferences data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to update preferences' },
      { status: 500 }
    )
  }
}

// DELETE /api/users/preferences - Reset preferences to default
export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    await prisma.userPreferences.deleteMany({
      where: { userId: session.user.id },
    })

    return NextResponse.json({
      success: true,
      message: 'Preferences reset to default successfully',
    })
  } catch (error) {
    console.error('Error resetting user preferences:', error)
    return NextResponse.json(
      { error: 'Failed to reset preferences' },
      { status: 500 }
    )
  }
}

