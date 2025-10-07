import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import {
  parseFormData,
  validateFile,
  generateFileName,
  processAndSaveImage,
  uploadPaths,
} from '@/lib/upload'
import { z } from 'zod'

const uploadImageSchema = z.object({
  type: z.enum(['product', 'avatar', 'category', 'general']).default('general'),
  entityId: z.string().optional(),
  alt: z.string().optional(),
  caption: z.string().optional(),
})

// POST /api/upload/images - Upload images
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const { fields, files } = await parseFormData(request)
    
    // Validate fields
    const validatedFields = uploadImageSchema.parse(fields)
    
    // Check if files were uploaded
    if (!files.images || files.images.length === 0) {
      return NextResponse.json(
        { error: 'No images provided' },
        { status: 400 }
      )
    }

    // Limit number of files
    if (files.images.length > 10) {
      return NextResponse.json(
        { error: 'Maximum 10 images allowed per upload' },
        { status: 400 }
      )
    }

    const uploadedImages = []
    const errors = []

    for (let i = 0; i < files.images.length; i++) {
      const file = files.images[i]
      
      try {
        // Validate file
        const validation = validateFile(file, 'image')
        if (!validation.valid) {
          errors.push({
            file: file.name,
            error: validation.error,
          })
          continue
        }

        // Generate filename
        const filename = generateFileName(file.name, validatedFields.type)
        
        // Determine upload directory
        let uploadDir = uploadPaths.products
        if (validatedFields.type === 'avatar') {
          uploadDir = uploadPaths.avatars
        }

        // Process and save image
        const imagePaths = await processAndSaveImage(file, uploadDir, filename)

        // Save to database
        const uploadRecord = await prisma.upload.create({
          data: {
            filename: filename,
            originalName: file.name,
            mimeType: file.type,
            size: file.size,
            path: imagePaths.original,
            thumbnailPath: imagePaths.thumbnail,
            mediumPath: imagePaths.medium,
            largePath: imagePaths.large,
            uploadedById: session.user.id,
            type: validatedFields.type.toUpperCase(),
            entityId: validatedFields.entityId,
            alt: validatedFields.alt,
            caption: validatedFields.caption,
          },
        })

        uploadedImages.push({
          id: uploadRecord.id,
          filename: uploadRecord.filename,
          originalName: uploadRecord.originalName,
          size: uploadRecord.size,
          type: uploadRecord.type,
          paths: {
            original: imagePaths.original,
            thumbnail: imagePaths.thumbnail,
            medium: imagePaths.medium,
            large: imagePaths.large,
          },
          alt: uploadRecord.alt,
          caption: uploadRecord.caption,
          createdAt: uploadRecord.createdAt,
        })
      } catch (error) {
        console.error(`Error processing file ${file.name}:`, error)
        errors.push({
          file: file.name,
          error: 'Failed to process image',
        })
      }
    }

    // Return results
    const response: any = {
      success: true,
      message: `${uploadedImages.length} image(s) uploaded successfully`,
      data: {
        images: uploadedImages,
        count: uploadedImages.length,
      },
    }

    if (errors.length > 0) {
      response.errors = errors
      response.message += `, ${errors.length} failed`
    }

    return NextResponse.json(response, { status: 201 })
  } catch (error) {
    console.error('Error uploading images:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid upload parameters', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to upload images' },
      { status: 500 }
    )
  }
}

// GET /api/upload/images - Get uploaded images
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(request.url)
    const type = searchParams.get('type')
    const entityId = searchParams.get('entityId')
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 100)
    const skip = (page - 1) * limit

    // Build where clause
    const where: any = {
      uploadedById: session.user.id,
    }

    if (type) {
      where.type = type.toUpperCase()
    }

    if (entityId) {
      where.entityId = entityId
    }

    // Get images with pagination
    const [images, total] = await Promise.all([
      prisma.upload.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          filename: true,
          originalName: true,
          size: true,
          type: true,
          path: true,
          thumbnailPath: true,
          mediumPath: true,
          largePath: true,
          alt: true,
          caption: true,
          entityId: true,
          createdAt: true,
        },
      }),
      prisma.upload.count({ where }),
    ])

    return NextResponse.json({
      success: true,
      data: {
        images: images.map(image => ({
          ...image,
          paths: {
            original: image.path,
            thumbnail: image.thumbnailPath,
            medium: image.mediumPath,
            large: image.largePath,
          },
        })),
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    })
  } catch (error) {
    console.error('Error fetching images:', error)
    return NextResponse.json(
      { error: 'Failed to fetch images' },
      { status: 500 }
    )
  }
}

