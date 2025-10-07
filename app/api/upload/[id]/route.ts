import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { deleteFile, deleteImageFiles } from '@/lib/upload'
import { z } from 'zod'

const updateUploadSchema = z.object({
  alt: z.string().optional(),
  caption: z.string().optional(),
  entityId: z.string().optional(),
})

// GET /api/upload/[id] - Get specific upload
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const upload = await prisma.upload.findFirst({
      where: {
        id: params.id,
        uploadedById: session.user.id,
      },
      include: {
        uploadedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    })

    if (!upload) {
      return NextResponse.json(
        { error: 'Upload not found' },
        { status: 404 }
      )
    }

    // Format response based on file type
    const response: any = {
      id: upload.id,
      filename: upload.filename,
      originalName: upload.originalName,
      size: upload.size,
      mimeType: upload.mimeType,
      type: upload.type,
      path: upload.path,
      alt: upload.alt,
      caption: upload.caption,
      entityId: upload.entityId,
      uploadedBy: upload.uploadedBy,
      createdAt: upload.createdAt,
      updatedAt: upload.updatedAt,
    }

    // Add image-specific paths if it's an image
    if (upload.mimeType?.startsWith('image/')) {
      response.paths = {
        original: upload.path,
        thumbnail: upload.thumbnailPath,
        medium: upload.mediumPath,
        large: upload.largePath,
      }
    }

    return NextResponse.json({
      success: true,
      data: response,
    })
  } catch (error) {
    console.error('Error fetching upload:', error)
    return NextResponse.json(
      { error: 'Failed to fetch upload' },
      { status: 500 }
    )
  }
}

// PUT /api/upload/[id] - Update upload metadata
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const body = await request.json()
    const validatedData = updateUploadSchema.parse(body)

    // Check if upload exists and belongs to user
    const existingUpload = await prisma.upload.findFirst({
      where: {
        id: params.id,
        uploadedById: session.user.id,
      },
    })

    if (!existingUpload) {
      return NextResponse.json(
        { error: 'Upload not found' },
        { status: 404 }
      )
    }

    // Update upload metadata
    const updatedUpload = await prisma.upload.update({
      where: { id: params.id },
      data: {
        alt: validatedData.alt,
        caption: validatedData.caption,
        entityId: validatedData.entityId,
        updatedAt: new Date(),
      },
      include: {
        uploadedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    })

    // Format response
    const response: any = {
      id: updatedUpload.id,
      filename: updatedUpload.filename,
      originalName: updatedUpload.originalName,
      size: updatedUpload.size,
      mimeType: updatedUpload.mimeType,
      type: updatedUpload.type,
      path: updatedUpload.path,
      alt: updatedUpload.alt,
      caption: updatedUpload.caption,
      entityId: updatedUpload.entityId,
      uploadedBy: updatedUpload.uploadedBy,
      createdAt: updatedUpload.createdAt,
      updatedAt: updatedUpload.updatedAt,
    }

    // Add image-specific paths if it's an image
    if (updatedUpload.mimeType?.startsWith('image/')) {
      response.paths = {
        original: updatedUpload.path,
        thumbnail: updatedUpload.thumbnailPath,
        medium: updatedUpload.mediumPath,
        large: updatedUpload.largePath,
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Upload updated successfully',
      data: response,
    })
  } catch (error) {
    console.error('Error updating upload:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid update data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to update upload' },
      { status: 500 }
    )
  }
}

// DELETE /api/upload/[id] - Delete upload
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    // Check if upload exists and belongs to user (or user is admin)
    const upload = await prisma.upload.findFirst({
      where: {
        id: params.id,
        OR: [
          { uploadedById: session.user.id },
          { uploadedBy: { role: 'ADMIN' } }, // Allow admin to delete any upload
        ],
      },
    })

    if (!upload) {
      return NextResponse.json(
        { error: 'Upload not found' },
        { status: 404 }
      )
    }

    // Check if upload is being used
    const isUsed = await checkUploadUsage(params.id)
    if (isUsed.inUse) {
      return NextResponse.json(
        { 
          error: 'Cannot delete upload as it is currently being used',
          details: isUsed.usage,
        },
        { status: 409 }
      )
    }

    // Delete from database
    await prisma.upload.delete({
      where: { id: params.id },
    })

    // Delete physical file(s) (async, don't wait)
    if (upload.mimeType?.startsWith('image/')) {
      deleteImageFiles(upload.path).catch(console.error)
    } else {
      deleteFile(upload.path).catch(console.error)
    }

    return NextResponse.json({
      success: true,
      message: 'Upload deleted successfully',
    })
  } catch (error) {
    console.error('Error deleting upload:', error)
    return NextResponse.json(
      { error: 'Failed to delete upload' },
      { status: 500 }
    )
  }
}

// Helper function to check if upload is being used
async function checkUploadUsage(uploadId: string): Promise<{
  inUse: boolean
  usage: string[]
}> {
  const usage: string[] = []

  try {
    // Check if used in products
    const productCount = await prisma.product.count({
      where: {
        images: {
          has: uploadId,
        },
      },
    })

    if (productCount > 0) {
      usage.push(`Used in ${productCount} product(s)`)
    }

    // Check if used as user avatar
    const userCount = await prisma.user.count({
      where: {
        image: {
          contains: uploadId,
        },
      },
    })

    if (userCount > 0) {
      usage.push(`Used as avatar for ${userCount} user(s)`)
    }

    // Check if used in categories
    const categoryCount = await prisma.category.count({
      where: {
        image: {
          contains: uploadId,
        },
      },
    })

    if (categoryCount > 0) {
      usage.push(`Used in ${categoryCount} category/categories`)
    }

    return {
      inUse: usage.length > 0,
      usage,
    }
  } catch (error) {
    console.error('Error checking upload usage:', error)
    return {
      inUse: false,
      usage: [],
    }
  }
}